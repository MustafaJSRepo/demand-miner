import { CONFIG } from "../config";
import {
  fetchJson,
  recencyCutoffUnix,
  redditTimeBucket,
  sleep,
  truncate,
} from "../util";
import { apifyReady, runActor } from "./apify";
import type { ExpandResult, Signal } from "../types";

export async function redditMine(
  ex: ExpandResult,
  limit: number,
  withComments: boolean,
  maxAgeDays: number
): Promise<Signal[]> {
  // Preferred path: Apify actor (bypasses Reddit's app/OAuth gate entirely).
  if (apifyReady() && CONFIG.apify.redditActor) {
    return redditViaApify(ex, limit, withComments, maxAgeDays);
  }
  // Fallback: Reddit OAuth (if creds present) or public JSON (often 403'd).
  return redditViaApi(ex, limit, withComments, maxAgeDays);
}

function withinAge(s: Signal, cutoff: number): boolean {
  if (!s.createdAt) return true; // keep unknown-age signals
  const t = Date.parse(s.createdAt);
  return isNaN(t) ? true : t / 1000 >= cutoff;
}

// ---------------------------------------------------------------------------
// Apify path
// ---------------------------------------------------------------------------
async function redditViaApify(
  ex: ExpandResult,
  limit: number,
  withComments: boolean,
  maxAgeDays: number
): Promise<Signal[]> {
  // Search WITHIN the target subreddits, not globally. OR-match several key
  // phrases (a narrow AND query matches almost nothing). Reddit's t bucket is
  // coarse; precise recency is enforced afterwards via createdAt.
  const q = encodeURIComponent(
    ex.keywords.slice(0, 6).map((k) => `"${k}"`).join(" OR ")
  );
  const t = redditTimeBucket(maxAgeDays);
  const subs = ex.subreddits
    .filter((s) => /^[A-Za-z0-9_]+$/.test(s))
    .slice(0, 12);
  const startUrls = subs.map((sub) => ({
    url: `https://www.reddit.com/r/${sub}/search/?q=${q}&restrict_sr=1&sort=relevance&t=${t}`,
  }));

  // maxItems is a TOTAL cap across all start URLs and the actor crawls them in
  // order, so a low cap fills from the first 2-3 subreddits and never reaches
  // the rest. Cap posts per search instead and size maxItems so every
  // subreddit gets crawled (posts + their top comments).
  const perSub = Math.max(3, Math.ceil(limit / Math.max(1, subs.length)));
  const commentsPerPost = withComments ? 3 : 0;
  const input: any = {
    startUrls,
    searchPosts: true,
    searchComments: withComments,
    maxItems: perSub * (1 + commentsPerPost) * Math.max(1, subs.length),
    maxPostCount: perSub,
    maxComments: commentsPerPost,
    proxy: { useApifyProxy: true },
  };
  if (CONFIG.apify.redditSessionToken) input.sessionToken = CONFIG.apify.redditSessionToken;

  // Reuse an existing Apify dataset (e.g. a run whose synthesis failed)
  // instead of paying for a new crawl.
  const reuse = process.env.DM_APIFY_DATASET;
  const items = reuse
    ? await fetchJson(
        `https://api.apify.com/v2/datasets/${reuse}/items?token=${CONFIG.apify.token}&clean=true`
      )
    : await runActor(CONFIG.apify.redditActor, input);
  const signals: Signal[] = [];
  for (const it of items) {
    const text = it.body || it.text || it.selftext || it.title || "";
    if (!text) continue;
    const isComment = (it.dataType || it.type || "") === "comment";
    signals.push({
      source: "reddit",
      kind: isComment ? "comment" : "discussion",
      title: it.title,
      text: truncate(text, isComment ? 400 : 600),
      url: it.url || it.link || it.postUrl || "",
      author: it.username || it.author || "",
      community:
        it.communityName || it.parsedCommunityName || it.subreddit || "",
      engagement: {
        score: it.upVotes ?? it.numberOfVotes ?? it.score,
        comments: it.numberOfComments ?? it.numComments,
      },
      createdAt: it.createdAt || it.created || it.createdAtIso,
    });
  }

  const cutoff = recencyCutoffUnix(maxAgeDays);
  return signals.filter((s) => withinAge(s, cutoff));
}

// ---------------------------------------------------------------------------
// Native API path (OAuth if creds present, else public JSON)
// ---------------------------------------------------------------------------
let cachedToken: string | null = null;

async function getToken(): Promise<string | null> {
  const { clientId, clientSecret, userAgent } = CONFIG.reddit;
  if (!clientId || !clientSecret) return null;
  if (cachedToken) return cachedToken;
  try {
    const res = await fetch("https://www.reddit.com/api/v1/access_token", {
      method: "POST",
      headers: {
        Authorization:
          "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64"),
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": userAgent,
      },
      body: "grant_type=client_credentials",
    });
    if (!res.ok) return null;
    const j = await res.json();
    cachedToken = j.access_token;
    return cachedToken;
  } catch {
    return null;
  }
}

async function rget(path: string, params: Record<string, string | number>) {
  const token = await getToken();
  const base = token ? "https://oauth.reddit.com" : "https://www.reddit.com";
  const suffix = token ? "" : ".json";
  const qs = new URLSearchParams(
    Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)]))
  ).toString();
  const url = `${base}${path}${suffix}?${qs}`;
  const headers: Record<string, string> = { "User-Agent": CONFIG.reddit.userAgent };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetchJson(url, { headers });
}

async function redditViaApi(
  ex: ExpandResult,
  limit: number,
  withComments: boolean,
  maxAgeDays: number
): Promise<Signal[]> {
  const signals: Signal[] = [];

  const subs = new Set<string>(
    ex.subreddits.map((s) => s.replace(/^r\//, "").trim()).filter(Boolean)
  );
  try {
    const disc = await rget("/subreddits/search", {
      q: ex.keywords.slice(0, 4).join(" "),
      limit: 10,
      sort: "relevance",
    });
    for (const c of disc?.data?.children || []) {
      if (c.data?.display_name) subs.add(c.data.display_name);
    }
  } catch {
    /* best-effort */
  }
  const subList = Array.from(subs).slice(0, 12);

  const query = ex.painPhrases
    .slice(0, 3)
    .concat(ex.keywords.slice(0, 3))
    .join(" OR ");
  const perSub = Math.max(3, Math.ceil(limit / Math.max(1, subList.length)));
  const topPosts: any[] = [];

  for (const sub of subList) {
    try {
      const j = await rget(`/r/${sub}/search`, {
        q: query,
        restrict_sr: 1,
        sort: "top",
        t: redditTimeBucket(maxAgeDays),
        limit: perSub,
      });
      for (const c of j?.data?.children || []) {
        const d = c.data;
        if (!d) continue;
        topPosts.push(d);
        signals.push({
          source: "reddit",
          kind: "discussion",
          title: d.title,
          text: truncate(d.selftext || d.title, 600),
          url: `https://reddit.com${d.permalink}`,
          author: d.author,
          community: `r/${sub}`,
          engagement: { score: d.score, comments: d.num_comments },
          createdAt: new Date((d.created_utc || 0) * 1000).toISOString(),
        });
      }
      await sleep(400);
    } catch {
      /* skip a failing sub */
    }
  }

  if (withComments) {
    const hot = [...topPosts]
      .sort((a, b) => (b.num_comments || 0) - (a.num_comments || 0))
      .slice(0, 6);
    for (const d of hot) {
      try {
        const j = await rget(`/r/${d.subreddit}/comments/${d.id}`, {
          limit: 15,
          sort: "top",
          depth: 1,
        });
        const comments = j?.[1]?.data?.children || [];
        for (const c of comments.slice(0, 10)) {
          const cd = c.data;
          if (!cd?.body || cd.body === "[deleted]" || cd.body === "[removed]") continue;
          signals.push({
            source: "reddit",
            kind: "comment",
            text: truncate(cd.body, 400),
            url: `https://reddit.com${d.permalink}`,
            author: cd.author,
            community: `r/${d.subreddit}`,
            engagement: { score: cd.score },
          });
        }
        await sleep(400);
      } catch {
        /* skip */
      }
    }
  }

  const cutoff = recencyCutoffUnix(maxAgeDays);
  return signals.filter((s) => withinAge(s, cutoff));
}
