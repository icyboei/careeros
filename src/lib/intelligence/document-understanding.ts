import { createHash } from "node:crypto";
import * as cheerio from "cheerio";
import { extractText } from "unpdf";

export interface RetrievedDocument {
  url: string;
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

export function assertSafeHttpUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`Unsupported protocol: ${parsed.protocol}`);
  }
  return parsed;
}

export function sha256Hex(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

/**
 * Compliant document retrieval (no auth/CAPTCHA bypass, explicit User-Agent, timeout & size limit).
 */
export async function fetchOfficialDocument(
  url: string,
): Promise<RetrievedDocument> {
  const parsed = assertSafeHttpUrl(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(parsed.toString(), {
      signal: controller.signal,
      headers: {
        "User-Agent": "CareerOS-Intelligence-Bot/1.0 (official-source-monitor)",
        Accept: "application/pdf,text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} fetching ${parsed.toString()}`);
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
      url: parsed.toString(),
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
    doc.url.toLowerCase().endsWith(".pdf")
  ) {
    return parsePdfBuffer(doc.buffer, ocrProvider);
  }
  if (doc.contentType.includes("html") || doc.contentType.includes("xml")) {
    return parseHtmlContent(doc.buffer.toString("utf8"), doc.url);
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
