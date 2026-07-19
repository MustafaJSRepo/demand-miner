import { expand as expandStage } from "./stages/expand";
import { synthesize } from "./stages/synthesize";
import { synthesizeMessages } from "./stages/synthesize-messages";
import { redditMine } from "./sources/reddit";
import { hnMine } from "./sources/hackernews";
import { linkedinMine } from "./sources/linkedin";
import type { AnyBrief, Mode, Signal, SourceName } from "./types";

export interface PipelineOpts {
  sources: SourceName[];
  limit: number;
  comments: boolean;
  maxAgeDays: number;
  mode: Mode;
}

export async function runPipeline(query: string, opts: PipelineOpts): Promise<AnyBrief> {
  console.log(`\n[expand] expanding query...`);
  const ex = await expandStage(query);
  console.log(`  ICP: ${ex.icp}`);
  console.log(
    `  ${ex.subreddits.length} candidate subreddits, ${ex.keywords.length} keywords`
  );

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

  const label = opts.mode === "messages" ? "message brief" : "offer brief";
  console.log(`\n[synthesize] ${signals.length} signals -> ${label}...`);
  return opts.mode === "messages"
    ? synthesizeMessages(query, ex, signals, used)
    : synthesize(query, ex, signals, used);
}
