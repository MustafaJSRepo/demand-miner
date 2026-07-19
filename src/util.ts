export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function recencyCutoffUnix(days: number): number {
  return Math.floor(Date.now() / 1000) - days * 86400;
}

// Reddit's `t` param only has coarse buckets; pick the tightest that still
// contains the window. Precise filtering is done afterwards via createdAt.
export function redditTimeBucket(days: number): string {
  if (days <= 1) return "day";
  if (days <= 7) return "week";
  if (days <= 31) return "month";
  if (days <= 366) return "year";
  return "all";
}

// harvestapi LinkedIn post-search `postedLimit` buckets.
export function linkedinPostedLimit(days: number): string {
  if (days <= 1) return "24h";
  if (days <= 7) return "week";
  if (days <= 31) return "month";
  if (days <= 93) return "3months";
  if (days <= 186) return "6months";
  if (days <= 400) return "year";
  return "any";
}

// Remove lone/unpaired UTF-16 surrogates (broken emoji, or pairs split by
// truncation). These serialize into invalid JSON and 400 the Anthropic API.
export function sanitizeText(s: string): string {
  return (s || "").replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    ""
  );
}

export function truncate(s: string, n: number): string {
  s = (s || "").replace(/\s+/g, " ").trim();
  const t = s.length > n ? s.slice(0, n) + "..." : s;
  return sanitizeText(t);
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function stripHtml(s: string): string {
  return (s || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");
}

export async function fetchJson(
  url: string,
  opts: RequestInit = {},
  retries = 3
): Promise<any> {
  let lastErr: unknown;
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, opts);
      if (res.status === 429 || res.status === 503) {
        await sleep(1500 * (i + 1));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.json();
    } catch (e) {
      lastErr = e;
      if (i === retries) throw e;
      await sleep(1000 * (i + 1));
    }
  }
  throw lastErr;
}
