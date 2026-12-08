import { llmStructured } from "../llm";
import type { ExpandResult } from "../types";

const strArr = { type: "array", items: { type: "string" } };

const SCHEMA = {
  type: "object",
  properties: {
    icp: { type: "string" },
    keywords: strArr,
    painPhrases: strArr,
    subreddits: strArr,
    leadMagnetSignalPhrases: strArr,
    competitors: strArr,
  },
  required: [
    "icp",
    "keywords",
    "painPhrases",
    "subreddits",
    "leadMagnetSignalPhrases",
    "competitors",
  ],
};

// Tool-use does not strictly enforce array types, and the model occasionally
// returns a comma-joined string instead of an array. Coerce defensively.
function toArray(v: any): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === "string")
    return v
      .split(/[\n;,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  return [];
}

function buildResult(r: any): ExpandResult {
  return {
    icp: typeof r.icp === "string" ? r.icp : String(r.icp ?? ""),
    keywords: toArray(r.keywords).slice(0, 20),
    painPhrases: toArray(r.painPhrases).slice(0, 20),
    subreddits: toArray(r.subreddits)
      .map((s) => s.replace(/^r\//i, ""))
      .slice(0, 20),
    leadMagnetSignalPhrases: toArray(r.leadMagnetSignalPhrases).slice(0, 12),
    competitors: toArray(r.competitors).slice(0, 12),
  };
}

export async function expand(query: string): Promise<ExpandResult> {
  // Fully steered run: skip the LLM call when phrases and subreddits are given.
  const r: ExpandResult =
    process.env.DM_KEYWORDS && process.env.DM_SUBREDDITS
      ? {
          icp: query,
          keywords: [],
          painPhrases: (process.env.DM_PAIN || "").split("|").map((s) => s.trim()).filter(Boolean),
          subreddits: [],
          leadMagnetSignalPhrases: [],
          competitors: [],
        }
      : await expandRaw(query);
  // Manual steering (comma/pipe separated) when the model's scaffolding misses.
  const kw = process.env.DM_KEYWORDS;
  const subs = process.env.DM_SUBREDDITS;
  if (kw) r.keywords = kw.split("|").map((s) => s.trim()).filter(Boolean);
  if (subs) r.subreddits = subs.split(",").map((s) => s.trim().replace(/^r\//i, "")).filter(Boolean);
  return r;
}

async function expandRaw(query: string): Promise<ExpandResult> {
  const system =
    "You are a B2B market research strategist. Given a broad query about an industry or ICP, produce the search scaffolding needed to mine demand signals (painpoints and lead-magnet interest) across Reddit, Hacker News, and LinkedIn. Every list field must be a JSON array of short strings, and each list must be reasonably full (aim for the counts requested).";

  const user = `Broad query: "${query}"

Fill the scaffolding (each list is a JSON array of short strings):
- icp: one sentence describing the ideal customer this query implies
- keywords: 8-15 search terms. ORDER MATTERS: the first 6 are OR-searched as exact phrases inside each subreddit, so they must be SHORT (1-3 words) and in the plain words buyers actually type in post titles and comments (e.g. "AI consultant", "ServiceTitan", "estimating software"), not vendor/marketing jargon that nobody writes (e.g. NOT "fractional CAIO", "AI readiness assessment"). Put niche jargon only after the first 6.
- painPhrases: 8-15 ways people phrase their frustrations, the way they'd complain to a peer
- subreddits: 8-15 subreddit names (no "r/" prefix) likely to contain this audience or their problems
- leadMagnetSignalPhrases: 6-10 phrases indicating a giveaway/lead-magnet post ("comment X and I'll send", "free template", "DM me")
- competitors: 5-10 example companies, tools, or creators serving this market`;

  const tool = {
    name: "record_scaffolding",
    description: "Record the market-research search scaffolding.",
    input_schema: SCHEMA,
  };

  // Retry once if the model under-generates (thin lists poison downstream search).
  let last: ExpandResult | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await llmStructured<any>(system, user, tool, 2500);
    last = buildResult(r);
    if (last.keywords.length >= 6 && last.subreddits.length >= 6) return last;
  }
  return last as ExpandResult;
}
