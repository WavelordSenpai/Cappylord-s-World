// ============================================================================
// CAPPYLORD — server/linkViewer.js
// Safe link viewer for Cappy: fetches external pages/worlds sent by Viresh,
// parses title, text description, and images while strictly guarding against
// private IP ranges and SSRF.
// ============================================================================

const BLOCKED_HOST_REGEX =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|169\.254\.\d+\.\d+|0\.0\.0\.0|::1|\[::1\]|.*\.local|.*\.internal)$/i;

export function extractUrlsFromText(text) {
  if (typeof text !== 'string') return [];
  const rx = /https?:\/\/[^\s<>"'()]+/gi;
  const matches = text.match(rx) || [];
  return Array.from(new Set(matches.map((u) => u.replace(/[.,;!?)]+$/, ''))));
}

export function isSafePublicUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return { safe: false, reason: 'invalid_url' };
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { safe: false, reason: 'unsupported_protocol' };
    }
    const hostname = parsed.hostname.toLowerCase();
    if (BLOCKED_HOST_REGEX.test(hostname)) {
      return { safe: false, reason: 'private_host_blocked' };
    }
    return { safe: true, url: parsed.href, hostname };
  } catch (err) {
    return { safe: false, reason: 'malformed_url' };
  }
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

function extractMetaContent(html, pattern) {
  const match = html.match(pattern);
  return match && match[1] ? cleanHtmlText(match[1]) : '';
}

export async function fetchLinkContent(rawUrl) {
  const check = isSafePublicUrl(rawUrl);
  if (!check.safe) {
    return { ok: false, url: rawUrl, error: `Blocked link (${check.reason})` };
  }

  try {
    const res = await fetch(check.url, {
      method: 'GET',
      headers: {
        'User-Agent': 'CappyLord/1.0 (+Polynesian Island Explorer for Viresh)',
        Accept: 'text/html,application/xhtml+xml,application/json,text/plain,image/*;q=0.8,*/*;q=0.5',
      },
      signal: AbortSignal.timeout(8000),
      redirect: 'follow',
    });

    if (!res.ok) {
      return {
        ok: false,
        url: check.url,
        status: res.status,
        error: `Could not open link (HTTP ${res.status})`,
      };
    }

    const contentType = String(res.headers.get('content-type') || '').toLowerCase();

    if (contentType.startsWith('image/')) {
      return {
        ok: true,
        url: check.url,
        isImage: true,
        title: 'Image file',
        summary: `An image file at ${check.url} (${contentType})`,
        text: `[Image file: ${check.url}]`,
        images: [check.url],
      };
    }

    const rawBuffer = await res.arrayBuffer();
    const decoder = new TextDecoder('utf-8', { fatal: false });
    const rawText = decoder.decode(rawBuffer.slice(0, 180_000));

    if (contentType.includes('application/json')) {
      const jsonSnippet = rawText.slice(0, 1200);
      return {
        ok: true,
        url: check.url,
        title: 'JSON data',
        summary: `JSON data from ${check.hostname}: ${jsonSnippet.slice(0, 240)}`,
        text: jsonSnippet,
        images: [],
      };
    }

    // Parse HTML
    const title =
      extractMetaContent(rawText, /<title[^>]*>([^<]+)<\/title>/i) ||
      extractMetaContent(rawText, /<meta\s+property=["']og:title["']\s+content=["']([^"']+)["']/i) ||
      check.hostname;

    const description =
      extractMetaContent(rawText, /<meta\s+name=["']description["']\s+content=["']([^"']+)["']/i) ||
      extractMetaContent(rawText, /<meta\s+property=["']og:description["']\s+content=["']([^"']+)["']/i) ||
      '';

    // Extract image URLs and alt tags
    const images = [];
    const ogImg = extractMetaContent(rawText, /<meta\s+property=["']og:image["']\s+content=["']([^"']+)["']/i);
    if (ogImg) images.push(ogImg);

    const imgMatches = rawText.matchAll(/<img[^>]+src=["']([^"']+)["'][^>]*alt=["']([^"']*)["']/gi);
    for (const m of imgMatches) {
      if (images.length >= 4) break;
      const src = m[1];
      const alt = (m[2] || '').trim();
      if (src && !src.startsWith('data:')) {
        try {
          const resolved = new URL(src, check.url).href;
          images.push(alt ? `${resolved} (${alt})` : resolved);
        } catch {
          // ignore relative resolution errors
        }
      }
    }

    const bodyClean = cleanHtmlText(rawText);
    const bodySnippet = bodyClean.slice(0, 1500);

    const summaryParts = [
      title ? `Title: ${title}` : '',
      description ? `About: ${description}` : '',
      bodySnippet ? `Content: ${bodySnippet.slice(0, 400)}...` : '',
    ].filter(Boolean);

    return {
      ok: true,
      url: check.url,
      title: title.slice(0, 100),
      description: description.slice(0, 200),
      summary: summaryParts.join(' · ').slice(0, 400),
      text: bodySnippet,
      images: images.slice(0, 3),
    };
  } catch (err) {
    const msg = err?.message || 'timeout/network error';
    return {
      ok: false,
      url: check.url,
      error: `Could not load page (${msg.slice(0, 80)})`,
    };
  }
}
