export interface ExtractedImageItem {
  url: string;
  ext?: string;
}

export interface ExtractedSocialMedia {
  title: string;
  extractor: 'Instagram' | 'Facebook';
  images: ExtractedImageItem[];
}

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

const CRAWLER_HEADERS: Record<string, string> = {
  'User-Agent':
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

export function isInstagramUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return (
      host === 'instagram.com' ||
      host.endsWith('.instagram.com') ||
      host === 'instagr.am'
    );
  } catch {
    return false;
  }
}

export function isFacebookUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return (
      host === 'facebook.com' ||
      host.endsWith('.facebook.com') ||
      host === 'fb.com' ||
      host.endsWith('.fb.com') ||
      host === 'fb.watch'
    );
  } catch {
    return false;
  }
}

export function isSocialUrl(rawUrl: string): boolean {
  return isInstagramUrl(rawUrl) || isFacebookUrl(rawUrl);
}

export function isLikelyPhotoOnlyUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const path = parsed.pathname.toLowerCase();
    if (isFacebookUrl(rawUrl)) {
      return (
        path === '/photo' ||
        path === '/photo/' ||
        path === '/photo.php' ||
        path.includes('/photos/')
      );
    }
    return false;
  } catch {
    return false;
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&#x0*27;/gi, "'")
    .replace(/&#x0*2F;/gi, '/')
    .replace(/&#x0*3D;/gi, '=')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    );
}

function unescapeJsonUrl(input: string): string {
  return input
    .replace(/\\\//g, '/')
    .replace(/\\u0026/gi, '&')
    .replace(/\\u0025/gi, '%')
    .replace(/\\u003d/gi, '=')
    .replace(/\\u002f/gi, '/');
}

function isJunkImageUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    !lower.startsWith('http') ||
    lower.includes('rsrc.php') ||
    lower.includes('static.xx.fbcdn.net') ||
    lower.includes('static.cdninstagram.com') ||
    lower.includes('emoji.php') ||
    lower.includes('/1x1.') ||
    lower.includes('blank.gif')
  );
}

function inferImageExt(url: string): string {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    if (pathname.endsWith('.png')) return 'png';
    if (pathname.endsWith('.webp')) return 'webp';
    return 'jpg';
  } catch {
    return 'jpg';
  }
}

function dedupeImageUrls(urls: string[]): ExtractedImageItem[] {
  const seen = new Set<string>();
  const result: ExtractedImageItem[] = [];
  for (const raw of urls) {
    const cleaned = raw.trim();
    if (!cleaned || isJunkImageUrl(cleaned) || seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push({ url: cleaned, ext: inferImageExt(cleaned) });
  }
  return result;
}

function extractMetaContents(html: string, keys: string[]): string[] {
  const results: string[] = [];
  const metaRegex = /<meta\s+[^>]*>/gi;
  let match: RegExpExecArray | null;

  while ((match = metaRegex.exec(html)) !== null) {
    const tag = match[0];
    const propMatch = tag.match(/(?:property|name)=["']([^"']+)["']/i);
    if (!propMatch) continue;
    const prop = propMatch[1].toLowerCase();
    if (!keys.includes(prop)) continue;

    const contentMatch = tag.match(/content=["']([^"']*)["']/i);
    if (contentMatch && contentMatch[1]) {
      results.push(decodeHtmlEntities(contentMatch[1]));
    }
  }

  return results;
}

function extractHtmlTitle(html: string): string | undefined {
  const ogTitle = extractMetaContents(html, ['og:title', 'twitter:title'])[0];
  if (ogTitle) return ogTitle.trim();

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch && titleMatch[1]) {
    return decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim();
  }
  return undefined;
}

async function fetchHtml(
  url: string,
  headers: Record<string, string>
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(url, {
      headers,
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/html') && !contentType.includes('xhtml')) {
      return null;
    }
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface IgMediaNode {
  display_url?: string;
  display_resources?: { src?: string; config_width?: number }[];
  edge_sidecar_to_children?: { edges?: { node?: IgMediaNode }[] };
  edge_media_to_caption?: { edges?: { node?: { text?: string } }[] };
  owner?: { username?: string };
}

function pickBestIgResource(node: IgMediaNode): string | undefined {
  if (Array.isArray(node.display_resources) && node.display_resources.length > 0) {
    const sorted = [...node.display_resources].sort(
      (a, b) => (b.config_width || 0) - (a.config_width || 0)
    );
    if (sorted[0]?.src) return sorted[0].src;
  }
  return node.display_url;
}

function parseInstagramEmbedJson(html: string): {
  images: string[];
  title?: string;
} {
  const images: string[] = [];
  let title: string | undefined;

  // Pattern 1: "contextJSON":"{...}" inside embed script
  const contextMatch = html.match(/"contextJSON":"((?:[^"\\]|\\.)*)"/);
  if (contextMatch && contextMatch[1]) {
    try {
      const unescaped = JSON.parse(`"${contextMatch[1]}"`) as string;
      const contextObj = JSON.parse(unescaped) as {
        gql_data?: { shortcode_media?: IgMediaNode };
      };
      const media = contextObj?.gql_data?.shortcode_media;
      if (media) {
        const caption = media.edge_media_to_caption?.edges?.[0]?.node?.text;
        if (caption) {
          title = caption.split(/\r?\n/)[0].slice(0, 100);
        } else if (media.owner?.username) {
          title = `Instagram post by @${media.owner.username}`;
        }

        const children = media.edge_sidecar_to_children?.edges;
        if (Array.isArray(children) && children.length > 0) {
          for (const edge of children) {
            const src = edge.node ? pickBestIgResource(edge.node) : undefined;
            if (src) images.push(src);
          }
        } else {
          const src = pickBestIgResource(media);
          if (src) images.push(src);
        }
      }
    } catch {
      // Ignore malformed embedded JSON and fall back to regex
    }
  }

  // Pattern 2: EmbeddedMediaImage <img> tag in embed HTML
  if (images.length === 0) {
    const imgRegex =
      /<img[^>]+class=["'][^"']*EmbeddedMediaImage[^"']*["'][^>]+src=["']([^"']+)["']|<img[^>]+src=["']([^"']+)["'][^>]+class=["'][^"']*EmbeddedMediaImage[^"']*["']/gi;
    let m: RegExpExecArray | null;
    while ((m = imgRegex.exec(html)) !== null) {
      const src = decodeHtmlEntities(m[1] || m[2] || '');
      if (src) images.push(src);
    }
  }

  return { images, title };
}

async function extractInstagramImages(
  url: string
): Promise<ExtractedSocialMedia | null> {
  const match = url.match(
    /instagram\.com\/(?:[^/]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i
  );
  const shortcode = match?.[2];

  if (shortcode) {
    const embedUrl = `https://www.instagram.com/p/${shortcode}/embed/captioned/`;
    const embedHtml = await fetchHtml(embedUrl, BROWSER_HEADERS);
    if (embedHtml) {
      const parsed = parseInstagramEmbedJson(embedHtml);
      const deduped = dedupeImageUrls(parsed.images);
      if (deduped.length > 0) {
        return {
          title: parsed.title || `Instagram Post (${shortcode})`,
          extractor: 'Instagram',
          images: deduped,
        };
      }
    }
  }

  const pageHtml =
    (await fetchHtml(url, CRAWLER_HEADERS)) ||
    (await fetchHtml(url, BROWSER_HEADERS));
  if (!pageHtml) return null;

  const metaImages = dedupeImageUrls(
    extractMetaContents(pageHtml, ['og:image', 'twitter:image'])
  );
  if (metaImages.length === 0) return null;

  return {
    title:
      extractHtmlTitle(pageHtml) ||
      (shortcode ? `Instagram Post (${shortcode})` : 'Instagram Post'),
    extractor: 'Instagram',
    images: metaImages,
  };
}

function extractFacebookJsonImages(html: string): string[] {
  const urls: string[] = [];
  const patterns = [
    /"photo_image":\{"uri":"(https:[^"]+)"/g,
    /"viewer_image":\{"uri":"(https:[^"]+)"/g,
    /"full_width_image":\{"uri":"(https:[^"]+)"/g,
    /"image":\{"uri":"(https:\\\/\\\/scontent[^"]+)"/g,
  ];

  for (const regex of patterns) {
    let m: RegExpExecArray | null;
    while ((m = regex.exec(html)) !== null) {
      const raw = unescapeJsonUrl(m[1]);
      // Skip tiny avatar/icon thumbnails
      if (
        raw.includes('p50x50') ||
        raw.includes('s50x50') ||
        raw.includes('p32x32') ||
        raw.includes('s32x32')
      ) {
        continue;
      }
      urls.push(raw);
    }
  }
  return urls;
}

async function extractFacebookImages(
  url: string
): Promise<ExtractedSocialMedia | null> {
  const crawlerHtml = await fetchHtml(url, CRAWLER_HEADERS);
  if (crawlerHtml) {
    const metaImages = dedupeImageUrls(
      extractMetaContents(crawlerHtml, ['og:image', 'twitter:image'])
    );
    if (metaImages.length > 0) {
      return {
        title: extractHtmlTitle(crawlerHtml) || 'Facebook Post',
        extractor: 'Facebook',
        images: metaImages,
      };
    }
  }

  const browserHtml = await fetchHtml(url, {
    ...BROWSER_HEADERS,
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'none',
  });
  if (!browserHtml) return null;

  const metaImages = extractMetaContents(browserHtml, [
    'og:image',
    'twitter:image',
  ]);
  const jsonImages = extractFacebookJsonImages(browserHtml);
  const combined = dedupeImageUrls([...metaImages, ...jsonImages]);

  if (combined.length === 0) return null;

  return {
    title: extractHtmlTitle(browserHtml) || 'Facebook Post',
    extractor: 'Facebook',
    images: combined,
  };
}

export async function extractSocialImages(
  url: string
): Promise<ExtractedSocialMedia | null> {
  if (isInstagramUrl(url)) {
    return extractInstagramImages(url);
  }
  if (isFacebookUrl(url)) {
    return extractFacebookImages(url);
  }
  return null;
}
