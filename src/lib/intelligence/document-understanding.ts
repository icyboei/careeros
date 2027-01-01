import { createHash } from "node:crypto";
import dnsCallback, { type LookupAddress } from "node:dns";
import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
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
  titleHint?: string | null;
  descriptionHint?: string | null;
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

/**
 * Socket-level DNS lookup that validates resolved IP(s) immediately before
 * TCP connect, closing the DNS-rebinding TOCTOU window between preflight DNS
 * resolution and the actual HTTP/HTTPS socket connection.
 */
export function createPinnedDnsLookup(
  resolver: (
    hostname: string,
    opts: { all: true },
    cb: (err: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void,
  ) => void = (hostname, opts, cb) => dnsCallback.lookup(hostname, opts, cb),
) {
  return function pinnedLookup(
    hostname: string,
    options: dnsCallback.LookupOptions | number,
    callback: (
      err: NodeJS.ErrnoException | null,
      address: string | LookupAddress[],
      family?: number,
    ) => void,
  ) {
    const wantAll =
      typeof options === "object" && options !== null && options.all === true;

    if (net.isIP(hostname)) {
      if (isPrivateOrReservedIp(hostname)) {
        const err = new Error(
          `Blocked private or reserved IP address: ${hostname}`,
        ) as NodeJS.ErrnoException;
        err.code = "ERR_SSRF_BLOCKED";
        callback(err, wantAll ? [] : "");
        return;
      }
      const fam = net.isIPv6(hostname) ? 6 : 4;
      if (wantAll) {
        callback(null, [{ address: hostname, family: fam }]);
      } else {
        callback(null, hostname, fam);
      }
      return;
    }

    resolver(hostname, { all: true }, (err, addresses) => {
      if (err) {
        callback(err, wantAll ? [] : "");
        return;
      }
      if (!addresses || addresses.length === 0) {
        const e = new Error(
          `DNS resolution failed for ${hostname}`,
        ) as NodeJS.ErrnoException;
        e.code = "ENOTFOUND";
        callback(e, wantAll ? [] : "");
        return;
      }
      for (const rec of addresses) {
        if (isPrivateOrReservedIp(rec.address)) {
          const blocked = new Error(
            `Blocked hostname ${hostname} resolving to private/reserved IP ${rec.address}`,
          ) as NodeJS.ErrnoException;
          blocked.code = "ERR_SSRF_BLOCKED";
          callback(blocked, wantAll ? [] : "");
          return;
        }
      }
      if (wantAll) {
        callback(null, addresses);
      } else {
        callback(null, addresses[0]!.address, addresses[0]!.family);
      }
    });
  };
}

function requestWithPinnedDns(
  targetUrl: string,
  timeoutMs: number,
  maxBytes: number,
): Promise<{
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  buffer?: Buffer;
}> {
  const parsed = new URL(targetUrl);
  const isHttps = parsed.protocol === "https:";
  const lib = isHttps ? https : http;
  const pinnedLookup = createPinnedDnsLookup();

  return new Promise((resolve, reject) => {
    const req = lib.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (isHttps ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method: "GET",
        timeout: timeoutMs,
        lookup: pinnedLookup as unknown as typeof dnsCallback.lookup,
        servername:
          isHttps && !net.isIP(parsed.hostname) ? parsed.hostname : undefined,
        headers: {
          "User-Agent":
            "CareerOS-Intelligence-Bot/1.0 (official-source-monitor)",
          Accept:
            "application/pdf,application/rss+xml,application/atom+xml,application/xml,text/xml,text/html;q=0.9,*/*;q=0.8",
        },
      },
      (res) => {
        const statusCode = res.statusCode ?? 0;
        if (statusCode >= 300 && statusCode < 400 && res.headers.location) {
          res.resume();
          resolve({ statusCode, headers: res.headers });
          return;
        }
        if (statusCode < 200 || statusCode >= 300) {
          res.resume();
          resolve({ statusCode, headers: res.headers });
          return;
        }

        const contentType = String(
          res.headers["content-type"] ?? "application/octet-stream",
        ).toLowerCase();
        if (!isAllowedContentType(contentType, targetUrl)) {
          res.destroy();
          reject(new Error(`Unsupported Content-Type: ${contentType}`));
          return;
        }

        const contentLength = res.headers["content-length"];
        if (contentLength && Number(contentLength) > maxBytes) {
          res.destroy();
          reject(
            new Error(`Document Content-Length exceeds ${maxBytes} byte limit.`),
          );
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;
        res.on("data", (chunk: Buffer) => {
          total += chunk.byteLength;
          if (total > maxBytes) {
            res.destroy(
              new Error(`Document stream exceeded ${maxBytes} byte limit.`),
            );
            return;
          }
          chunks.push(chunk);
        });
        res.on("error", (err) => reject(err));
        res.on("end", () => {
          resolve({
            statusCode,
            headers: res.headers,
            buffer: Buffer.concat(chunks),
          });
        });
      },
    );

    req.on("timeout", () => {
      req.destroy(new Error(`Request timed out after ${timeoutMs}ms`));
    });
    req.on("error", (err) => reject(err));
    req.end();
  });
}

/**
 * Compliant document retrieval with socket-level IP-pinned DNS validation
 * (anti-DNS-rebinding), per-hop redirect validation, Content-Type validation,
 * and streaming download size limits.
 */
export async function fetchOfficialDocument(
  url: string,
): Promise<RetrievedDocument> {
  let currentUrl = (await assertSafePublicHttpUrl(url, false)).toString();
  let lastStatus = 0;
  let lastHeaders: http.IncomingHttpHeaders = {};
  let buffer: Buffer | undefined;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let result: Awaited<ReturnType<typeof requestWithPinnedDns>>;
    try {
      result = await requestWithPinnedDns(
        currentUrl,
        FETCH_TIMEOUT_MS,
        MAX_DOWNLOAD_BYTES,
      );
    } catch (err) {
      const e = err as NodeJS.ErrnoException;
      const msg = e?.message || String(err);
      if (msg.startsWith("Unsupported Content-Type:") || msg.includes("byte limit")) {
        throw err;
      }
      const codeDetail = e?.code ? ` (${e.code}: ${msg})` : ` (${msg})`;
      throw new Error(`fetch failed${codeDetail} fetching ${currentUrl}`);
    }

    lastStatus = result.statusCode;
    lastHeaders = result.headers;
    buffer = result.buffer;

    const locationHeader = Array.isArray(lastHeaders.location)
      ? lastHeaders.location[0]
      : lastHeaders.location;
    if (lastStatus >= 300 && lastStatus < 400 && locationHeader) {
      if (hop === MAX_REDIRECTS) {
        throw new Error(`Exceeded maximum redirects (${MAX_REDIRECTS}).`);
      }
      const nextUrl = new URL(locationHeader, currentUrl).toString();
      currentUrl = (await assertSafePublicHttpUrl(nextUrl, false)).toString();
      continue;
    }
    break;
  }

  if (lastStatus < 200 || lastStatus >= 300 || !buffer) {
    throw new Error(`HTTP ${lastStatus || "ERR"} fetching ${currentUrl}`);
  }

  const contentType = String(
    lastHeaders["content-type"] ?? "application/octet-stream",
  ).toLowerCase();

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
    httpStatus: lastStatus,
    retrievedAt: new Date(),
  };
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
  const pages = (
    Array.isArray(result.text) ? result.text : [String(result.text ?? "")]
  ).map((pg) =>
    pg
      .replace(/\0/g, "")
      .replace(/[ \t]+/g, " ")
      .replace(/\r\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
  );
  let fullText = pages.join("\n\n").trim();
  const needsOcr = fullText.length < 80;

  if (needsOcr && ocrProvider) {
    const ocrText = await ocrProvider.extractTextFromImageOrScannedPdf(buffer);
    if (ocrText.trim().length > fullText.length) {
      fullText = ocrText.trim();
    }
  }

  // Build a clean title hint from the first substantive non-boilerplate PDF line(s)
  const firstLines = fullText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length >= 4 && l.length <= 120 && !/^(page \d+|\d+)$/i.test(l))
    .slice(0, 6);
  let titleHint: string | null = null;
  if (firstLines.length > 0) {
    const l0 = firstLines[0]!;
    const l1 = firstLines[1];
    // Combine split uppercase/short PDF banner titles (e.g. "SMART INDIA" + "HACKATHON 2026")
    if (
      l1 &&
      l0.length <= 30 &&
      l1.length <= 45 &&
      !/[:.]$/.test(l0) &&
      (l0 === l0.toUpperCase() || /^(notice|guidelines|advertisement)$/i.test(l0))
    ) {
      titleHint = `${l0} ${l1}`.replace(/\s+/g, " ").trim();
    } else {
      titleHint = l0;
    }
    titleHint = titleHint.replace(/#[A-Za-z0-9_]+.*$/, "").trim() || titleHint;
  }

  return {
    kind: "PDF",
    text: fullText,
    pages,
    titleHint,
    descriptionHint: null,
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

function cleanHtmlTitleCandidate(raw: string | undefined | null): string | null {
  if (!raw) return null;
  let cleaned = raw.replace(/\s+/g, " ").trim();
  // Strip common trailing portal suffixes after |, –, or —
  cleaned = cleaned
    .replace(/\s*[|\u2013\u2014]\s*[^|\u2013\u2014]{2,50}$/, "")
    .replace(/\s+-\s+(?:Official|Home|Portal|EACEA|DAAD|Chevening|Fulbright).*$/i, "")
    .trim();
  if (cleaned.length < 5 || cleaned.length > 160) return null;
  if (
    /^(home|loading|skip to|student program site|index|untitled|request rejected|access denied|403 forbidden|404 not found)/i.test(
      cleaned,
    )
  ) {
    return null;
  }
  return cleaned;
}

function isGenericHeading(h: string | null): boolean {
  if (!h) return true;
  return /^(the\s+scholarship|scholarships?|fellowships?|overview|about|careers?\s*(?:home\s*\/\s*careers?)?|welcome|introduction|programmes?|programs?)$/i.test(
    h.trim(),
  );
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

  // Extract metadata hints before removing chrome elements
  const ogTitle = $('meta[property="og:title"]').attr("content");
  const docTitle = $("title").first().text();
  const mainH1 = $("main h1, article h1, [role='main'] h1, h1")
    .first()
    .text();
  const h1Clean = cleanHtmlTitleCandidate(mainH1);
  const ogClean = cleanHtmlTitleCandidate(ogTitle);
  const docClean = cleanHtmlTitleCandidate(docTitle);
  const titleHint =
    (h1Clean && !isGenericHeading(h1Clean) ? h1Clean : null) ??
    (ogClean && !isGenericHeading(ogClean) ? ogClean : null) ??
    (docClean && !isGenericHeading(docClean) ? docClean : null) ??
    h1Clean ??
    ogClean ??
    docClean;

  const metaDesc =
    $('meta[name="description"]').attr("content")?.replace(/\s+/g, " ").trim() ??
    $('meta[property="og:description"]')
      .attr("content")
      ?.replace(/\s+/g, " ")
      .trim() ??
    null;

  // Remove non-content chrome before extracting readable blocks
  $(
    "script, style, noscript, svg, iframe, nav, footer, aside, [role='navigation'], [role='banner'], [role='contentinfo'], .skip-link, .breadcrumb, .breadcrumbs, .cookie, .cookie-banner, .visually-hidden, .sr-only, header nav",
  ).remove();

  // Preserve block boundaries as newlines for cleaner extraction & RAG excerpts
  const root = $("main, article, [role='main']").first();
  const scope = root.length > 0 && root.text().trim().length >= 160 ? root : $("body");
  const blocks: string[] = [];
  scope.find("h1, h2, h3, h4, p, li, tr").each((_, el) => {
    const line = $(el).text().replace(/\s+/g, " ").trim();
    if (
      line.length >= 12 &&
      !/^(skip to|cookie|privacy policy|all rights reserved|©|loading page|share on|follow us|in this section)/i.test(
        line,
      )
    ) {
      if (blocks[blocks.length - 1] !== line) {
        blocks.push(line);
      }
    }
  });

  const blockText = blocks.join("\n").trim();
  const rawFallback = scope.text().replace(/\s+/g, " ").trim();
  const text = blockText.length >= 120 ? blockText : rawFallback;

  const firstParagraph = blocks.find(
    (b) => b.length >= 60 && b !== titleHint && !/^(page contents|menu|search)/i.test(b),
  );
  const descriptionHint =
    metaDesc && metaDesc.length >= 40
      ? metaDesc
      : firstParagraph ?? null;

  return {
    kind: "HTML",
    text,
    pages: [text],
    titleHint,
    descriptionHint,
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
