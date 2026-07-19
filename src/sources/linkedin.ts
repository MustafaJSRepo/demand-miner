import { CONFIG } from "../config";
import { linkedinPostedLimit, truncate } from "../util";
import { apifyReady, runActor } from "./apify";
import type { ExpandResult, Signal } from "../types";

export function linkedinAvailable(): boolean {
  return apifyReady() && !!CONFIG.apify.linkedinActor;
}

// LinkedIn post search via harvestapi/linkedin-post-search (no cookies). Surfaces
// posts (often giveaway / lead-magnet posts) with real engagement counts, which
// validate what content and free assets the niche actually wants. Set
// APIFY_TOKEN + LINKEDIN_APIFY_ACTOR to enable.
export async function linkedinMine(
  ex: ExpandResult,
  limit: number,
  maxAgeDays: number
): Promise<Signal[]> {
  if (!linkedinAvailable()) {
    console.log(
      "  [linkedin] skipped - set APIFY_TOKEN and LINKEDIN_APIFY_ACTOR to enable"
    );
    return [];
  }

  // Giveaway/lead-magnet phrases x niche keywords, plus a couple raw keyword
  // queries so we catch pain posts too.
  // maxPosts is per query, so keep the query count small for cost control.
  const searchQueries = ex.leadMagnetSignalPhrases
    .slice(0, 2)
    .flatMap((p) => ex.keywords.slice(0, 1).map((k) => `${p} ${k}`))
    .concat(ex.keywords.slice(0, 1))
    .slice(0, 3);

  const input = {
    searchQueries,
    maxPosts: limit,
    sortBy: "relevance",
    postedLimit: linkedinPostedLimit(maxAgeDays),
  };

  const items = await runActor(CONFIG.apify.linkedinActor, input);
  const signals: Signal[] = [];
  for (const it of items) {
    const text = it.content || it.text || it.postText || "";
    if (!text) continue;
    const eng = it.engagement || {};
    signals.push({
      source: "linkedin",
      kind: "post",
      text: truncate(text, 600),
      url: it.linkedinUrl || it.url || it.shareLinkedinUrl || "",
      author: it.author?.name || it.authorName || "",
      // author headline is useful ICP context (is the poster in our ICP or a
      // competitor/marketer?).
      community: it.author?.info ? truncate(it.author.info, 50) : undefined,
      engagement: {
        reactions: eng.likes ?? eng.reactionsCount ?? it.numLikes,
        comments: eng.comments ?? it.numComments,
      },
      createdAt: it.postedAt?.date || it.postedAt?.timestamp || it.date,
    });
  }
  return signals;
}
