import { env } from "./env";
import type { SourceName } from "./types";

export const CONFIG = {
  model: env.MR_MODEL || "claude-sonnet-5",
  anthropicKey: env.ANTHROPIC_API_KEY || "",
  reddit: {
    clientId: env.REDDIT_CLIENT_ID || "",
    clientSecret: env.REDDIT_CLIENT_SECRET || "",
    userAgent: env.REDDIT_USER_AGENT || "demand-miner/0.1",
  },
  apify: {
    token: env.APIFY_TOKEN || "",
    // Default Reddit actor is free (open source). Override via REDDIT_APIFY_ACTOR.
    redditActor: env.REDDIT_APIFY_ACTOR || "trudax/reddit-scraper-lite",
    // Reddit now blocks logged-out search; the trudax actors need the
    // `reddit_session` cookie of a (preferably dedicated) Reddit account.
    redditSessionToken: env.REDDIT_SESSION_TOKEN || "",
    linkedinActor: env.LINKEDIN_APIFY_ACTOR || "",
  },
  defaults: {
    sources: ["reddit", "hackernews"] as SourceName[],
    perSourceLimit: 25,
    timeframe: "year",
    // Broad by default (~5yr) so we don't drop good threads. --recent narrows
    // to 90 days for present-pain messaging; --days N overrides.
    maxAgeDays: 1825,
  },
};
