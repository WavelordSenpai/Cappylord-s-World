// ============================================================================
// CAPPYLORD — server/linkViewer.js
// Safe link viewer for Cappy: fetches external pages/worlds explicitly shared
// by Viresh, parses title, text description, and images (plus optional inline
// image bytes for Gemini vision), while strictly guarding against private IPs,
// DNS rebinding/redirects, and oversized responses.
// ============================================================================

import dns from 'node:dns/promises';
import net from 'node:net';

const MAX_TEXT_BYTES = 180_000;
const MAX_IMAGE_BYTES = 1_500_000;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 8000;
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);

const BLOCKED_HOSTNAME_PATTERNS = [
  /^localhost$/i,
  /\.local$/i,
  /\.localhost$/i,
  /\.internal$/i,
  /\.arpa$/i,
  /^metadata\.google\.internal$/i,
  /^metadata$/i,
];

export const MAX_URL_LENGTH = 2048;

export function normalizeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function extractUrlsFromText(text) {
  if (typeof text !== 'string') return [];
  const rx = /https?:\/\/[^\s<>"'()]+/gi;
  const matches = text.match(rx) || [];
  const cleaned = [];
  const seen = new Set();
  for (const m of matches) {
    const stripped = m.replace(/[.,;!?)]+$/, '');
    const normalized = normalizeHttpUrl(stripped);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      cleaned.push(normalized);
    }
  }
  return cleaned;
}

/**
 * Splits long text into chunks of roughly `maxChunkChars`, preferring paragraph,
 * newline, sentence, or whitespace boundaries — and NEVER splitting inside a URL.
 */
export function splitLongTextIntoChunks(rawText, maxChunkChars = 4000) {
  const text = String(rawText || '');
  if (!text) return [];
  const limit = Math.max(200, Number(maxChunkChars) || 4000);
  if (text.length <= limit) return [text];

  // Collect URL spans so we never split mid-link
  const urlSpans = [];
  const urlRx = /https?:\/\/[^\s<>"'()]+/gi;
  let m;
  while ((m = urlRx.exec(text)) !== null) {
    urlSpans.push([m.index, m.index + m[0].length]);
  }
  const insideUrl = (pos) => urlSpans.some(([start, end]) => pos > start && pos < end);

  const chunks = [];
  let cursor = 0;
  while (cursor < text.length) {
    if (text.length - cursor <= limit) {
      chunks.push(text.slice(cursor));
      break;
    }
    const targetEnd = cursor + limit;
    let splitAt = -1;

    // Prefer paragraph break, then newline, then sentence end, then whitespace
    const candidates = ['\n\n', '\n', '. ', '! ', '? ', ' '];
    const minSearch = cursor + Math.floor(limit * 0.45);
    for (const sep of candidates) {
      let idx = text.lastIndexOf(sep, targetEnd);
      while (idx >= minSearch) {
        const candidatePos = idx + sep.length;
        if (!insideUrl(candidatePos)) {
          splitAt = candidatePos;
          break;
        }
        idx = text.lastIndexOf(sep, idx - 1);
      }
      if (splitAt > cursor) break;
    }

    // If still inside a huge URL or unbroken token, jump to the end of that URL/word
    if (splitAt <= cursor) {
      const hitSpan = urlSpans.find(([start, end]) => targetEnd > start && targetEnd < end);
      if (hitSpan) {
        splitAt = hitSpan[1];
      } else {
        const nextSpace = text.indexOf(' ', targetEnd);
        splitAt = nextSpace > targetEnd ? nextSpace : targetEnd;
      }
    }

    const piece = text.slice(cursor, splitAt);
    if (piece.length > 0) chunks.push(piece);
    cursor = splitAt;
  }
  return chunks;
}

function isBlockedIpv4(ip) {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8 ("this host")
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmark)
  if (a === 198 && b === 51 && parts[2] === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && parts[2] === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function expandIpv6(ip) {
  let addr = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (addr.includes('%')) addr = addr.split('%')[0];
  if (addr.includes('.')) {
    const lastColon = addr.lastIndexOf(':');
    if (lastColon === -1) return null;
    const v4 = addr.slice(lastColon + 1);
    if (net.isIPv4(v4)) {
      const p = v4.split('.').map(Number);
      const hi = ((p[0] << 8) | p[1]).toString(16);
      const lo = ((p[2] << 8) | p[3]).toString(16);
      addr = `${addr.slice(0, lastColon)}:${hi}:${lo}`;
    } else {
      return null;
    }
  }
  const halves = addr.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':').filter(Boolean) : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && left.length !== 8) return null;
  if (halves.length === 2 && missing < 0) return null;
  const groups = [...left, ...Array(Math.max(0, missing)).fill('0'), ...right];
  if (groups.length !== 8) return null;
  const nums = groups.map((g) => parseInt(g, 16));
  if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 0xffff)) return null;
  return nums;
}

function isBlockedIp(rawIp) {
  const ip = String(rawIp || '').trim().replace(/^\[|\]$/g, '');
  const version = net.isIP(ip);
  if (version === 4) return isBlockedIpv4(ip);
  if (version === 6) {
    const g = expandIpv6(ip);
    if (!g) return true;
    // :: (unspecified) and ::1 (loopback)
    const allZeroFirst7 = g.slice(0, 7).every((x) => x === 0);
    if (allZeroFirst7 && (g[7] === 0 || g[7] === 1)) return true;
    // IPv4-mapped IPv6 ::ffff:x.x.x.x
    if (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0xffff) {
      const v4 = `${(g[6] >> 8) & 0xff}.${g[6] & 0xff}.${(g[7] >> 8) & 0xff}.${g[7] & 0xff}`;
      return isBlockedIpv4(v4);
    }
    // 64:ff9b::/96 (NAT64 well-known prefix embedding IPv4)
    if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) {
      const v4 = `${(g[6] >> 8) & 0xff}.${g[6] & 0xff}.${(g[7] >> 8) & 0xff}.${g[7] & 0xff}`;
      return isBlockedIpv4(v4);
    }
    // fc00::/7 (unique local)
    if ((g[0] & 0xfe00) === 0xfc00) return true;
    // fe80::/10 (link-local)
    if ((g[0] & 0xffc0) === 0xfe80) return true;
    // ff00::/8 (multicast)
    if ((g[0] & 0xff00) === 0xff00) return true;
    // 2001:db8::/32 (documentation)
    if (g[0] === 0x2001 && g[1] === 0x0db8) return true;
    return false;
  }
  return true;
}

export function isSafePublicUrl(rawUrl) {
  const normalized = normalizeHttpUrl(rawUrl);
  if (!normalized) return { safe: false, reason: 'invalid_url' };
  const parsed = new URL(normalized);
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) return { safe: false, reason: 'missing_host' };

  for (const rx of BLOCKED_HOSTNAME_PATTERNS) {
    if (rx.test(hostname)) {
      return { safe: false, reason: 'private_host_blocked' };
    }
  }

  // Block bare IP literals pointing at non-public ranges
  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) {
      return { safe: false, reason: 'private_ip_blocked' };
    }
  } else if (/^\d+$/.test(hostname) || /^0x[0-9a-f]+$/i.test(hostname) || /^[0-7]+(\.[0-7]+){0,3}$/.test(hostname)) {
    // Reject obfuscated numeric/octal/hex IPv4 forms
    return { safe: false, reason: 'obfuscated_host_blocked' };
  }

  return { safe: true, url: normalized, hostname };
}

async function assertPublicDns(hostname) {
  const bare = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIP(bare)) {
    return isBlockedIp(bare) ? { safe: false, reason: 'private_ip_blocked' } : { safe: true };
  }
  try {
    const records = await dns.lookup(bare, { all: true, verbatim: true });
    if (!Array.isArray(records) || records.length === 0) {
      return { safe: false, reason: 'dns_lookup_empty' };
    }
    for (const rec of records) {
      if (!rec?.address || isBlockedIp(rec.address)) {
        return { safe: false, reason: 'private_dns_ip_blocked' };
      }
    }
    return { safe: true };
  } catch {
    return { safe: false, reason: 'dns_lookup_failed' };
  }
}

async function readStreamWithLimit(res, maxBytes) {
  if (!res.body || typeof res.body.getReader !== 'function') {
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > maxBytes ? buf.subarray(0, maxBytes) : buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      const remaining = maxBytes - total;
      if (remaining <= 0) {
        await reader.cancel().catch(() => {});
        break;
      }
      if (value.byteLength > remaining) {
        chunks.push(Buffer.from(value.buffer, value.byteOffset, remaining));
        total += remaining;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

async function safeFetchWithRedirects(rawUrl, acceptHeader, timeoutMs = FETCH_TIMEOUT_MS) {
  let currentUrl = rawUrl;
  const deadline = Date.now() + timeoutMs;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const check = isSafePublicUrl(currentUrl);
    if (!check.safe) {
      return { ok: false, url: currentUrl, error: `Blocked link (${check.reason})` };
    }
    const dnsCheck = await assertPublicDns(check.hostname);
    if (!dnsCheck.safe) {
      return { ok: false, url: check.url, error: `Blocked link (${dnsCheck.reason})` };
    }

    const remainingMs = Math.max(1500, deadline - Date.now());
    const res = await fetch(check.url, {
      method: 'GET',
      headers: {
        'User-Agent': 'CappyLord/1.0 (+Polynesian Island Explorer for Viresh)',
        Accept: acceptHeader,
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(remainingMs),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        return { ok: false, url: check.url, error: `Redirect missing location (HTTP ${res.status})` };
      }
      if (hop === MAX_REDIRECTS) {
        return { ok: false, url: check.url, error: 'Too many redirects' };
      }
      let nextUrl;
      try {
        nextUrl = new URL(location, check.url).href;
      } catch {
        return { ok: false, url: check.url, error: 'Invalid redirect URL' };
      }
      await res.body?.cancel?.().catch(() => {});
      currentUrl = nextUrl;
      continue;
    }

    return { ok: true, res, url: check.url, hostname: check.hostname };
  }

  return { ok: false, url: currentUrl, error: 'Too many redirects' };
}

function cleanHtmlText(html) {
  if (typeof html !== 'string') return '';
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
    .replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, ' ')
    .replace(/<nav\b[^<]*(?:(?!<\/nav>)<[^<]*)*<\/nav>/gi, ' ')
    .replace(/<footer\b[^<]*(?:(?!<\/footer>)<[^<]*)*<\/footer>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function parseAttr(tag, attrName) {
  const rx = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = tag.match(rx);
  if (!m) return '';
  return cleanHtmlText(m[1] ?? m[2] ?? m[3] ?? '');
}

function extractMetaValue(html, key, value) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  const wantKey = key.toLowerCase();
  const wantVal = value.toLowerCase();
  for (const tag of tags) {
    const k = parseAttr(tag, wantKey).toLowerCase();
    if (k === wantVal) {
      const content = parseAttr(tag, 'content');
      if (content) return content;
    }
  }
  return '';
}

function extractImagesFromHtml(html, baseUrl) {
  const found = [];
  const seen = new Set();

  const pushCandidate = (rawSrc, alt = '') => {
    if (!rawSrc || found.length >= 4) return;
    if (rawSrc.trim().toLowerCase().startsWith('data:')) return;
    let resolved;
    try {
      resolved = new URL(rawSrc.trim(), baseUrl).href;
    } catch {
      return;
    }
    const safeCheck = isSafePublicUrl(resolved);
    if (!safeCheck.safe || seen.has(safeCheck.url)) return;
    seen.add(safeCheck.url);
    found.push({ url: safeCheck.url, alt: String(alt || '').trim().slice(0, 80) });
  };

  const ogImg = extractMetaValue(html, 'property', 'og:image') || extractMetaValue(html, 'name', 'twitter:image');
  if (ogImg) pushCandidate(ogImg, 'preview image');

  const imgTags = html.match(/<img\b[^>]*>/gi) || [];
  for (const tag of imgTags) {
    if (found.length >= 4) break;
    const src = parseAttr(tag, 'src');
    const alt = parseAttr(tag, 'alt');
    pushCandidate(src, alt);
  }

  return found;
}

export async function fetchSafeImageInlineData(rawUrl) {
  try {
    const fetched = await safeFetchWithRedirects(
      rawUrl,
      'image/jpeg,image/png,image/webp,image/gif;q=0.9,*/*;q=0.1',
      5000
    );
    if (!fetched.ok) return null;
    const { res } = fetched;
    if (!res.ok) {
      await res.body?.cancel?.().catch(() => {});
      return null;
    }
    const rawMime = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_IMAGE_MIMES.has(rawMime)) {
      await res.body?.cancel?.().catch(() => {});
      return null;
    }
    const declaredLen = Number(res.headers.get('content-length') || '0');
    if (declaredLen > MAX_IMAGE_BYTES) {
      await res.body?.cancel?.().catch(() => {});
      return null;
    }
    const buf = await readStreamWithLimit(res, MAX_IMAGE_BYTES + 1);
    if (!buf.length || buf.length > MAX_IMAGE_BYTES) return null;
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    return { mimeType, data: buf.toString('base64'), url: fetched.url };
  } catch {
    return null;
  }
}

export async function fetchSafeMediaBytes(rawUrl, { maxBytes = 6 * 1024 * 1024, timeoutMs = 10_000 } = {}) {
  const initialCheck = isSafePublicUrl(rawUrl);
  if (!initialCheck.safe) {
    return { ok: false, error: `Blocked URL (${initialCheck.reason})`, url: rawUrl };
  }
  try {
    const fetched = await safeFetchWithRedirects(
      initialCheck.url,
      'image/jpeg,image/png,image/webp,image/gif,audio/*,video/*;q=0.7,*/*;q=0.2',
      timeoutMs
    );
    if (!fetched.ok) {
      return { ok: false, error: fetched.error, url: fetched.url };
    }
    const { res, url: finalUrl } = fetched;
    if (!res.ok) {
      await res.body?.cancel?.().catch(() => {});
      return { ok: false, error: `Could not download media (HTTP ${res.status})`, url: finalUrl };
    }
    const rawMime = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const declaredLen = Number(res.headers.get('content-length') || '0');
    if (declaredLen > maxBytes) {
      await res.body?.cancel?.().catch(() => {});
      return { ok: false, error: `Media too large (${Math.round(declaredLen / 1024)} KB)`, url: finalUrl };
    }
    const buf = await readStreamWithLimit(res, maxBytes + 1);
    if (!buf.length) return { ok: false, error: 'Downloaded media was empty', url: finalUrl };
    if (buf.length > maxBytes) return { ok: false, error: `Media exceeded ${Math.round(maxBytes / (1024 * 1024))} MB limit`, url: finalUrl };
    const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime || 'application/octet-stream';
    return {
      ok: true,
      url: finalUrl,
      mimeType: normalizedMime,
      bytes: buf.length,
      base64: buf.toString('base64'),
    };
  } catch (err) {
    return { ok: false, error: `Download failed (${err?.message || 'network error'})`, url: initialCheck.url };
  }
}

export async function fetchLinkContent(rawUrl, { includeImages = false, maxImages = 2 } = {}) {
  const initialCheck = isSafePublicUrl(rawUrl);
  if (!initialCheck.safe) {
    return { ok: false, url: rawUrl, error: `Blocked link (${initialCheck.reason})` };
  }

  try {
    const fetched = await safeFetchWithRedirects(
      initialCheck.url,
      'text/html,application/xhtml+xml,application/json,text/plain,image/*;q=0.8,*/*;q=0.5',
      FETCH_TIMEOUT_MS
    );
    if (!fetched.ok) {
      return { ok: false, url: fetched.url, error: fetched.error };
    }

    const { res, url: finalUrl, hostname: finalHostname } = fetched;
    if (!res.ok) {
      await res.body?.cancel?.().catch(() => {});
      return {
        ok: false,
        url: finalUrl,
        status: res.status,
        error: `Could not open link (HTTP ${res.status})`,
      };
    }

    const rawContentType = String(res.headers.get('content-type') || '').toLowerCase();
    const mime = rawContentType.split(';')[0].trim();

    if (mime.startsWith('image/')) {
      const inlineImages = [];
      if (includeImages && ALLOWED_IMAGE_MIMES.has(mime)) {
        const declaredLen = Number(res.headers.get('content-length') || '0');
        if (declaredLen <= MAX_IMAGE_BYTES) {
          const buf = await readStreamWithLimit(res, MAX_IMAGE_BYTES + 1);
          if (buf.length > 0 && buf.length <= MAX_IMAGE_BYTES) {
            inlineImages.push({
              mimeType: mime === 'image/jpg' ? 'image/jpeg' : mime,
              data: buf.toString('base64'),
              url: finalUrl,
            });
          }
        } else {
          await res.body?.cancel?.().catch(() => {});
        }
      } else {
        await res.body?.cancel?.().catch(() => {});
      }
      return {
        ok: true,
        url: finalUrl,
        isImage: true,
        title: 'Image file',
        summary: `An image file at ${finalUrl} (${mime})`,
        text: `[Image file: ${finalUrl}]`,
        images: [finalUrl],
        inlineImages,
      };
    }

    const buf = await readStreamWithLimit(res, MAX_TEXT_BYTES);
    const decoder = new TextDecoder('utf-8', { fatal: false });
    const rawText = decoder.decode(buf);

    if (mime.includes('application/json') || mime.endsWith('+json')) {
      const jsonSnippet = rawText.slice(0, 1200);
      return {
        ok: true,
        url: finalUrl,
        title: 'JSON data',
        summary: `JSON data from ${finalHostname}: ${jsonSnippet.slice(0, 240)}`,
        text: jsonSnippet,
        images: [],
        inlineImages: [],
      };
    }

    if (mime.startsWith('text/plain')) {
      const clean = rawText.replace(/\s+/g, ' ').trim().slice(0, 1500);
      return {
        ok: true,
        url: finalUrl,
        title: finalHostname,
        description: clean.slice(0, 200),
        summary: clean.slice(0, 400),
        text: clean,
        images: [],
        inlineImages: [],
      };
    }

    // Parse HTML
    const titleMatch = rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title =
      (titleMatch ? cleanHtmlText(titleMatch[1]) : '') ||
      extractMetaValue(rawText, 'property', 'og:title') ||
      finalHostname;

    const description =
      extractMetaValue(rawText, 'name', 'description') ||
      extractMetaValue(rawText, 'property', 'og:description') ||
      '';

    const extractedImages = extractImagesFromHtml(rawText, finalUrl);
    const imageLabels = extractedImages
      .slice(0, 3)
      .map((img) => (img.alt ? `${img.url} (${img.alt})` : img.url));

    const inlineImages = [];
    if (includeImages && extractedImages.length > 0 && maxImages > 0) {
      for (const candidate of extractedImages.slice(0, maxImages)) {
        const loaded = await fetchSafeImageInlineData(candidate.url);
        if (loaded) inlineImages.push(loaded);
      }
    }

    const bodyClean = cleanHtmlText(rawText);
    const bodySnippet = bodyClean.slice(0, 1500);

    const summaryParts = [
      title ? `Title: ${title}` : '',
      description ? `About: ${description}` : '',
      bodySnippet ? `Content: ${bodySnippet.slice(0, 400)}` : '',
    ].filter(Boolean);

    return {
      ok: true,
      url: finalUrl,
      title: title.slice(0, 100),
      description: description.slice(0, 200),
      summary: summaryParts.join(' · ').slice(0, 400),
      text: bodySnippet,
      images: imageLabels,
      inlineImages,
    };
  } catch (err) {
    const msg = err?.message || 'timeout/network error';
    return {
      ok: false,
      url: initialCheck.url,
      error: `Could not load page (${msg.slice(0, 80)})`,
    };
  }
}
