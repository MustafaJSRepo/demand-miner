import { expand as expandStage } from "./stages/expand";
import { synthesize } from "./stages/synthesize";
import { synthesizeMessages } from "./stages/synthesize-messages";
import { redditMine } from "./sources/reddit";
import { hnMine } from "./sources/hackernews";
import { linkedinMine } from "./sources/linkedin";
import type { AnyBrief, Mode, Signal, SourceName } from "./types";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { slugify } from "./util";

// Every harvest is saved before synthesis, so a failed synthesis (or a later
// re-synthesis) never needs a second paid crawl.
function saveSignals(query: string, ex: unknown, signals: Signal[]): string {
  const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "outputs", "signals");
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const path = join(dir, `${slugify(query)}-${stamp}.json`);
  writeFileSync(path, JSON.stringify({ query, harvestedAt: new Date().toISOString(), expand: ex, signals }, null, 2));
  return path;
}

export async function harvestOnly(query: string, opts: Omit<PipelineOpts, "mode">) {
  const { signals } = await harvest(query, opts);
  return { count: signals.length, path: lastSignalsPath };
}
let lastSignalsPath = "";

export interface PipelineOpts {
  sources: SourceName[];
  limit: number;
  comments: boolean;
  maxAgeDays: number;
  mode: Mode;
}

// Harvest once, synthesize one or both brief kinds. "both" halves Apify spend
// versus separate offers + messages runs on the same niche.
export async function runPipelineMulti(
  query: string,
  opts: Omit<PipelineOpts, "mode">,
  modes: Mode[]
): Promise<AnyBrief[]> {
  const { ex, signals, used } = await harvest(query, opts);
  const out: AnyBrief[] = [];
  for (const m of modes) {
    console.log(`\n[synthesize] ${signals.length} signals -> ${m} brief...`);
    let lastErr: any;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        out.push(
          m === "messages"
            ? await synthesizeMessages(query, ex, signals, used)
            : await synthesize(query, ex, signals, used)
        );
        lastErr = null;
        break;
      } catch (e: any) {
        lastErr = e;
        console.log(`  synth ${m} failed (attempt ${attempt + 1}): ${e.message}`);
      }
    }
    if (lastErr) throw lastErr;
  }
  return out;
}

async function harvest(query: string, opts: Omit<PipelineOpts, "mode">) {
  console.log(`\n[expand] expanding query...`);
  const ex = await expandStage(query);
  console.log(`  ICP: ${ex.icp}`);
  console.log(
    `  ${ex.subreddits.length} candidate subreddits, ${ex.keywords.length} keywords`
  );
  console.log(`  subreddits: ${ex.subreddits.slice(0, 12).join(", ")}`);
  console.log(`  reddit phrases: ${ex.keywords.slice(0, 6).join(" | ")}`);

  const signals: Signal[] = [];
  const used: SourceName[] = [];

  for (const src of opts.sources) {
    console.log(`\n[${src}] mining...`);
    try {
      let s: Signal[] = [];
      if (src === "reddit")
        s = await redditMine(ex, opts.limit, opts.comments, opts.maxAgeDays);
      else if (src === "hackernews") s = await hnMine(ex, opts.limit, opts.maxAgeDays);
      else if (src === "linkedin") s = await linkedinMine(ex, opts.limit, opts.maxAgeDays);
      console.log(`  ${s.length} signals`);
      if (s.length) {
        signals.push(...s);
        used.push(src);
      }
    } catch (e: any) {
      console.log(`  ${src} failed: ${e.message}`);
    }
  }

  if (!signals.length) {
    throw new Error(
      "No signals gathered from any source. Check network / credentials (add APIFY_TOKEN for Reddit; widen --days if recency filtered everything)."
    );
  }

  lastSignalsPath = saveSignals(query, ex, signals);
  console.log(`  signals saved: ${lastSignalsPath}`);
  return { ex, signals, used };
}

export async function runPipeline(query: string, opts: PipelineOpts): Promise<AnyBrief> {
  const { ex, signals, used } = await harvest(query, opts);
  const label = opts.mode === "messages" ? "message brief" : "offer brief";
  console.log(`\n[synthesize] ${signals.length} signals -> ${label}...`);
  return opts.mode === "messages"
    ? synthesizeMessages(query, ex, signals, used)
    : synthesize(query, ex, signals, used);
}
