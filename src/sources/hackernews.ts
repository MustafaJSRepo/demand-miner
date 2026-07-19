import { fetchJson, recencyCutoffUnix, stripHtml, truncate } from "../util";
import type { ExpandResult, Signal } from "../types";

// Hacker News via the free Algolia search API. No auth, great for B2B/SaaS/tech
// painpoints and "I wish a tool existed" discussion.
export async function hnMine(
  ex: ExpandResult,
  limit: number,
  maxAgeDays: number
): Promise<Signal[]> {
  const signals: Signal[] = [];
  const queries = ex.keywords.slice(0, 5).concat(ex.painPhrases.slice(0, 3));
  const seen = new Set<string>();
  const per = Math.max(3, Math.ceil(limit / Math.max(1, queries.length)) + 2);
  const recency = `&numericFilters=created_at_i>${recencyCutoffUnix(maxAgeDays)}`;

  for (const q of queries) {
    try {
      const j = await fetchJson(
        `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(
          q
        )}&tags=comment&hitsPerPage=${per}${recency}`
      );
      for (const h of j?.hits || []) {
        if (!h.comment_text || seen.has(h.objectID)) continue;
        seen.add(h.objectID);
        signals.push({
          source: "hackernews",
          kind: "comment",
          text: truncate(stripHtml(h.comment_text), 500),
          url: `https://news.ycombinator.com/item?id=${h.objectID}`,
          author: h.author,
          engagement: { score: h.points, comments: h.num_comments },
          createdAt: h.created_at,
        });
      }
    } catch {
      /* skip a failing query */
    }
  }

  return signals.slice(0, limit * 2);
}
