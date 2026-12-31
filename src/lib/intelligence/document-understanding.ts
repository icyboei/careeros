import { createHash } from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import * as cheerio from "cheerio";
import { extractText } from "unpdf";

export interface RetrievedDocument {
  url: string;
  finalUrl: string;
  contentType: string;
  buffer: Buffer;
  contentHash: string;
  httpStatus: number;
  retrievedAt: Date;
}

export interface ParsedDocumentContent {
  kind: "PDF" | "HTML" | "TEXT";
  text: string;
  pages: string[];
  discoveredLinks: Array<{ url: string; label: string }>;
  needsOcr: boolean;
}

export interface OcrProvider {
  readonly providerId: string;
  extractTextFromImageOrScannedPdf(buffer: Buffer): Promise<string>;
}

const MAX_BYTES = 25 * 1024 * 1024; // 25 MB safety limit
const FETCH_TIMEOUT_MS = 25_000;
const MAX_REDIRECTS = 5;

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (net.isIPv4(normalized)) {
    const parts = normalized.split(".").map(Number);
    const [a, b] = parts;
    if (a === undefined || b === undefined) return true;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // Link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }
  if (net.isIPv6(normalized)) {
    if (normalized === "::" || normalized === "::1") return true;
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true; // ULA
    if (normalized.startsWith("fe80:")) return true; // Link-local
    if (normalized.startsWith("::ffff:")) {
      return isPrivateOrReservedIp(normalized.slice(7));
    }
    return false;
  }
  return true;
}

/**
 * Validates that a URL is public HTTP(S) and does not target localhost or private/reserved networks.
 */
export async function assertSafePublicHttpUrl(
  rawUrl: string,
  resolveDns: boolean = true,
): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`Unsupported protocol: ${parsed.protocol}`);
  }
  if (parsed.username || parsed.password) {
    throw new Error("URLs with embedded credentials are not permitted.");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new Error(`Blocked internal hostname: ${host}`);
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error(`Blocked private or reserved IP address: ${host}`);
    }
    return parsed;
  }

  if (resolveDns) {
    const records = await dns.lookup(host, { all: true });
    if (records.length === 0) {
      throw new Error(`DNS resolution failed for ${host}`);
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new Error(
          `Blocked hostname ${host} resolving to private/reserved IP ${rec.address}`,
        );
      }
    }
  }

  return parsed;
}

export function sha256Hex(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

/**
 * Compliant document retrieval with SSRF protection and per-hop redirect validation.
 */
export async function fetchOfficialDocument(
  url: string,
): Promise<RetrievedDocument> {
  let currentUrl = (await assertSafePublicHttpUrl(url)).toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    let response: Response | null = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      response = await fetch(currentUrl, {
        signal: controller.signal,
        redirect: "manual",
        headers: {
          "User-Agent":
            "CareerOS-Intelligence-Bot/1.0 (official-source-monitor)",
          Accept:
            "application/pdf,text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      });

      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.get("location")
      ) {
        if (hop === MAX_REDIRECTS) {
          throw new Error(`Exceeded maximum redirects (${MAX_REDIRECTS}).`);
        }
        const nextUrl = new URL(
          response.headers.get("location")!,
          currentUrl,
        ).toString();
        currentUrl = (await assertSafePublicHttpUrl(nextUrl)).toString();
        continue;
      }
      break;
    }

    if (!response || !response.ok) {
      throw new Error(
        `HTTP ${response?.status ?? "ERR"} fetching ${currentUrl}`,
      );
    }

    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_BYTES) {
      throw new Error(`Document exceeds ${MAX_BYTES} byte limit.`);
    }

    const buffer = Buffer.from(arrayBuffer);
    const contentType =
      response.headers.get("content-type")?.toLowerCase() ??
      "application/octet-stream";

    return {
      url,
      finalUrl: currentUrl,
      contentType,
      buffer,
      contentHash: sha256Hex(buffer),
      httpStatus: response.status,
      retrievedAt: new Date(),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function parsePdfBuffer(
  buffer: Buffer,
  ocrProvider?: OcrProvider,
): Promise<ParsedDocumentContent> {
  const result = await extractText(new Uint8Array(buffer), {
    mergePages: false,
  });
  const pages = Array.isArray(result.text)
    ? result.text
    : [String(result.text ?? "")];
  let fullText = pages.join("\n\n").trim();
  const needsOcr = fullText.length < 80;

  if (needsOcr && ocrProvider) {
    const ocrText = await ocrProvider.extractTextFromImageOrScannedPdf(buffer);
    if (ocrText.trim().length > fullText.length) {
      fullText = ocrText.trim();
    }
  }

  return {
    kind: "PDF",
    text: fullText,
    pages,
    discoveredLinks: [],
    needsOcr: fullText.length < 80,
  };
}

export function parseHtmlContent(
  html: string,
  baseUrl: string,
): ParsedDocumentContent {
  const $ = cheerio.load(html);
  const discoveredLinks: Array<{ url: string; label: string }> = [];

  $("a[href]").each((_, el) => {
    const href = $(el).attr("href")?.trim();
    if (!href) return;
    try {
      const resolved = new URL(href, baseUrl).toString();
      if (resolved.startsWith("http://") || resolved.startsWith("https://")) {
        const label = $(el).text().replace(/\s+/g, " ").trim();
        discoveredLinks.push({ url: resolved, label });
      }
    } catch {
      // Ignore malformed hrefs
    }
  });

  $("script, style, noscript").remove();
  const text = $("body").text().replace(/\s+/g, " ").trim();

  return {
    kind: "HTML",
    text,
    pages: [text],
    discoveredLinks,
    needsOcr: false,
  };
}

export async function parseRetrievedDocument(
  doc: RetrievedDocument,
  ocrProvider?: OcrProvider,
): Promise<ParsedDocumentContent> {
  if (
    doc.contentType.includes("pdf") ||
    doc.finalUrl.toLowerCase().endsWith(".pdf")
  ) {
    return parsePdfBuffer(doc.buffer, ocrProvider);
  }
  if (doc.contentType.includes("html") || doc.contentType.includes("xml")) {
    return parseHtmlContent(doc.buffer.toString("utf8"), doc.finalUrl);
  }
  const text = doc.buffer.toString("utf8").trim();
  return {
    kind: "TEXT",
    text,
    pages: [text],
    discoveredLinks: [],
    needsOcr: false,
  };
}
