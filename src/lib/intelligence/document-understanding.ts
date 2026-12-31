import { createHash } from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import * as cheerio from "cheerio";
import { extractText, getDocumentProxy } from "unpdf";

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
  kind: "PDF" | "HTML" | "RSS" | "SITEMAP" | "TEXT";
  text: string;
  pages: string[];
  discoveredLinks: Array<{ url: string; label: string }>;
  paginationLinks: string[];
  needsOcr: boolean;
}

export interface OcrProvider {
  readonly providerId: string;
  extractTextFromImageOrScannedPdf(buffer: Buffer): Promise<string>;
}

export const MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024; // 25 MB streaming limit
export const MAX_PDF_PAGES = 150;
const FETCH_TIMEOUT_MS = 25_000;
const MAX_REDIRECTS = 5;

const ALLOWED_CONTENT_TYPES = [
  "application/pdf",
  "text/html",
  "application/xhtml+xml",
  "application/xml",
  "text/xml",
  "application/rss+xml",
  "application/atom+xml",
  "application/json",
  "text/plain",
];

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (net.isIPv4(normalized)) {
    const parts = normalized.split(".").map(Number);
    const [a, b] = parts;
    if (a === undefined || b === undefined) return true;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(normalized)) {
    if (normalized === "::" || normalized === "::1") return true;
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
    if (normalized.startsWith("fe80:")) return true;
    if (normalized.startsWith("::ffff:")) {
      return isPrivateOrReservedIp(normalized.slice(7));
    }
    return false;
  }
  return true;
}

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

export function isAllowedContentType(
  contentTypeHeader: string,
  url: string,
): boolean {
  const mime = contentTypeHeader.split(";")[0]?.trim().toLowerCase() ?? "";
  if (ALLOWED_CONTENT_TYPES.includes(mime)) {
    return true;
  }
  if (
    mime === "application/octet-stream" &&
    url.toLowerCase().endsWith(".pdf")
  ) {
    return true;
  }
  return false;
}

async function readStreamWithLimit(
  response: Response,
  maxBytes: number,
): Promise<Buffer> {
  const contentLength = response.headers.get("content-length");
  if (contentLength && Number(contentLength) > maxBytes) {
    throw new Error(`Document Content-Length exceeds ${maxBytes} byte limit.`);
  }

  if (!response.body) {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new Error(`Document exceeds ${maxBytes} byte limit.`);
    }
    return Buffer.from(ab);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error(`Document stream exceeded ${maxBytes} byte limit.`);
      }
      chunks.push(value);
    }
  }

  return Buffer.concat(chunks);
}

/**
 * Compliant document retrieval with SSRF protection, per-hop redirect validation,
 * Content-Type validation, and streaming download size limits.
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
      try {
        response = await fetch(currentUrl, {
          signal: controller.signal,
          redirect: "manual",
          headers: {
            "User-Agent":
              "CareerOS-Intelligence-Bot/1.0 (official-source-monitor)",
            Accept:
              "application/pdf,application/rss+xml,application/atom+xml,application/xml,text/xml,text/html;q=0.9,*/*;q=0.8",
          },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const cause =
          err instanceof Error && "cause" in err && err.cause
            ? (err.cause as { code?: string; message?: string })
            : null;
        const causeDetail = cause
          ? [cause.code, cause.message].filter(Boolean).join(": ")
          : "";
        throw new Error(
          causeDetail
            ? `${message} (${causeDetail}) fetching ${currentUrl}`
            : `${message} fetching ${currentUrl}`,
        );
      }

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

    const contentType =
      response.headers.get("content-type")?.toLowerCase() ??
      "application/octet-stream";

    if (!isAllowedContentType(contentType, currentUrl)) {
      throw new Error(`Unsupported Content-Type: ${contentType}`);
    }

    const buffer = await readStreamWithLimit(response, MAX_DOWNLOAD_BYTES);

    if (
      (contentType.includes("pdf") ||
        currentUrl.toLowerCase().endsWith(".pdf")) &&
      buffer.subarray(0, 5).toString("ascii") !== "%PDF-"
    ) {
      throw new Error("Malformed PDF: missing %PDF- header.");
    }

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
  const doc = await getDocumentProxy(new Uint8Array(buffer));
  if (doc.numPages > MAX_PDF_PAGES) {
    throw new Error(
      `PDF exceeds maximum page limit (${doc.numPages} > ${MAX_PDF_PAGES}).`,
    );
  }

  const result = await extractText(doc, { mergePages: false });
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
    paginationLinks: [],
    needsOcr: fullText.length < 80,
  };
}

export function parseFeedOrSitemapXml(
  xml: string,
  baseUrl: string,
): ParsedDocumentContent {
  const $ = cheerio.load(xml, { xmlMode: true });
  const discoveredLinks: Array<{ url: string; label: string }> = [];

  // RSS <item>
  $("item").each((_, el) => {
    const link = $(el).find("link").first().text().trim();
    const title = $(el).find("title").first().text().trim();
    if (link) {
      try {
        discoveredLinks.push({
          url: new URL(link, baseUrl).toString(),
          label: title,
        });
      } catch {
        // ignore
      }
    }
  });

  // Atom <entry>
  $("entry").each((_, el) => {
    const link = $(el).find("link").first().attr("href")?.trim();
    const title = $(el).find("title").first().text().trim();
    if (link) {
      try {
        discoveredLinks.push({
          url: new URL(link, baseUrl).toString(),
          label: title,
        });
      } catch {
        // ignore
      }
    }
  });

  if (discoveredLinks.length > 0) {
    return {
      kind: "RSS",
      text: $("channel > title, feed > title").first().text().trim(),
      pages: [],
      discoveredLinks,
      paginationLinks: [],
      needsOcr: false,
    };
  }

  // XML Sitemap <url><loc>
  $("url > loc, sitemap > loc").each((_, el) => {
    const loc = $(el).text().trim();
    if (loc) {
      try {
        discoveredLinks.push({
          url: new URL(loc, baseUrl).toString(),
          label: loc,
        });
      } catch {
        // ignore
      }
    }
  });

  return {
    kind: "SITEMAP",
    text: `Sitemap with ${discoveredLinks.length} URL(s).`,
    pages: [],
    discoveredLinks,
    paginationLinks: [],
    needsOcr: false,
  };
}

export function parseHtmlContent(
  html: string,
  baseUrl: string,
): ParsedDocumentContent {
  const $ = cheerio.load(html);
  const discoveredLinks: Array<{ url: string; label: string }> = [];
  const paginationLinks: string[] = [];

  $("a[href]").each((_, el) => {
    const href = $(el).attr("href")?.trim();
    if (!href) return;
    try {
      const resolved = new URL(href, baseUrl).toString();
      if (resolved.startsWith("http://") || resolved.startsWith("https://")) {
        const label = $(el).text().replace(/\s+/g, " ").trim();
        const rel = $(el).attr("rel")?.toLowerCase() ?? "";
        if (rel === "next" || /^next(\s*page)?$/i.test(label)) {
          paginationLinks.push(resolved);
        } else {
          discoveredLinks.push({ url: resolved, label });
        }
      }
    } catch {
      // Ignore malformed hrefs
    }
  });

  $("script, style, noscript, svg").remove();
  const mainText = $("main, article, [role='main']")
    .text()
    .replace(/\s+/g, " ")
    .trim();
  const bodyText = $("body").text().replace(/\s+/g, " ").trim();
  const text = mainText.length >= 200 ? mainText : bodyText;

  return {
    kind: "HTML",
    text,
    pages: [text],
    discoveredLinks,
    paginationLinks,
    needsOcr: false,
  };
}

export function parseJsonFeedContent(
  rawJson: string,
  baseUrl: string,
): ParsedDocumentContent {
  const discoveredLinks: Array<{ url: string; label: string }> = [];
  let text = "";
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    const items = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object"
        ? ((parsed as Record<string, unknown>).items ??
          (parsed as Record<string, unknown>).results ??
          (parsed as Record<string, unknown>).data ??
          (parsed as Record<string, unknown>).opportunities ??
          [])
        : [];
    if (Array.isArray(items)) {
      for (const item of items.slice(0, 50)) {
        if (!item || typeof item !== "object") continue;
        const rec = item as Record<string, unknown>;
        const urlVal = rec.url ?? rec.link ?? rec.officialUrl ?? rec.href;
        const labelVal = rec.title ?? rec.name ?? rec.label ?? "";
        if (typeof urlVal === "string" && urlVal.trim()) {
          try {
            const resolved = new URL(urlVal.trim(), baseUrl).toString();
            if (
              resolved.startsWith("http://") ||
              resolved.startsWith("https://")
            ) {
              discoveredLinks.push({
                url: resolved,
                label: typeof labelVal === "string" ? labelVal.trim() : "",
              });
            }
          } catch {
            // ignore invalid feed entry URL
          }
        }
      }
    }
    text = rawJson.slice(0, 8000);
  } catch {
    text = rawJson.slice(0, 4000);
  }

  return {
    kind: discoveredLinks.length > 0 ? "RSS" : "TEXT",
    text,
    pages: [text],
    discoveredLinks,
    paginationLinks: [],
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
  if (doc.contentType.includes("json")) {
    return parseJsonFeedContent(doc.buffer.toString("utf8"), doc.finalUrl);
  }
  if (
    doc.contentType.includes("xml") ||
    doc.contentType.includes("rss") ||
    doc.contentType.includes("atom")
  ) {
    const raw = doc.buffer.toString("utf8");
    if (
      raw.includes("<rss") ||
      raw.includes("<feed") ||
      raw.includes("<urlset") ||
      raw.includes("<sitemapindex")
    ) {
      return parseFeedOrSitemapXml(raw, doc.finalUrl);
    }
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
    paginationLinks: [],
    needsOcr: false,
  };
}
