import "./env";
import { CONFIG } from "./config";
import { harvestOnly, runPipeline, runPipelineMulti } from "./pipeline";
import { writeBrief } from "./output/brief";
import { linkedinAvailable } from "./sources/linkedin";
import type { Mode, SourceName } from "./types";

function parseArgs(argv: string[]) {
  const args = argv.slice(2);
  const flags: Record<string, string | boolean> = {};
  const positional: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = args[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(a);
    }
  }
  return { query: positional.join(" "), flags };
}

async function main() {
  const { query, flags } = parseArgs(process.argv);
  if (!query) {
    console.error(
      `Usage: npm run mine -- "<broad query>" [--mode offers|messages|both|signals] [--sources reddit,hackernews] [--linkedin] [--limit 25] [--comments] [--recent | --days N]`
    );
    process.exit(1);
  }
  const harvest = flags["harvest-only"] === true || flags.mode === "signals";
  if (!CONFIG.anthropicKey && !harvest) {
    console.error("Missing ANTHROPIC_API_KEY. Copy .env.example to .env and add your key.");
    process.exit(1);
  }

  const mode: Mode = flags.mode === "messages" ? "messages" : "offers";

  let sources = (
    typeof flags.sources === "string"
      ? flags.sources.split(",").map((s) => s.trim())
      : CONFIG.defaults.sources
  ) as SourceName[];
  // LinkedIn is opt-in: scraping LinkedIn is against its Terms of Service. Enable
  // per run with --linkedin (or list it explicitly in --sources). Requires
  // APIFY_TOKEN + LINKEDIN_APIFY_ACTOR; it silently skips if those are unset.
  const wantLinkedin = flags.linkedin === true || flags.linkedin === "true";
  if (wantLinkedin && !sources.includes("linkedin")) sources = [...sources, "linkedin"];
  if (sources.includes("linkedin") && !linkedinAvailable()) {
    console.warn(
      "  [linkedin] requested but not configured - set APIFY_TOKEN + LINKEDIN_APIFY_ACTOR in .env to enable"
    );
  }

  const limit = flags.limit ? parseInt(String(flags.limit), 10) : CONFIG.defaults.perSourceLimit;
  const comments = flags.comments === true || flags.comments === "true";
  const maxAgeDays = flags.days
    ? parseInt(String(flags.days), 10)
    : flags.recent
    ? 90
    : CONFIG.defaults.maxAgeDays;

  console.log(`Demand mining: "${query}"`);
  console.log(
    `Mode: ${mode} | sources: ${sources.join(", ")} | limit ${limit}/source | window ${maxAgeDays}d${comments ? " | +comments" : ""}`
  );

  if (harvest) {
    const r = await harvestOnly(query, { sources, limit, comments, maxAgeDays });
    console.log(`\nDone (harvest only). ${r.count} signals.\n  signals: ${r.path}`);
    return;
  }

  if (flags.mode === "both") {
    const briefs = await runPipelineMulti(
      query,
      { sources, limit, comments, maxAgeDays },
      ["offers", "messages"]
    );
    for (const b of briefs) {
      const { md } = writeBrief(b);
      console.log(`\nDone (${b.kind}). ${b.signalCount} signals.\n  brief:  ${md}`);
    }
    return;
  }

  const brief = await runPipeline(query, { sources, limit, comments, maxAgeDays, mode });
  const { md, json } = writeBrief(brief);

  if (brief.kind === "messages") {
    console.log(`\nDone. ${brief.edps.length} EDPs from ${brief.signalCount} signals.`);
    console.log(`  brief:  ${md}`);
    console.log(`  data:   ${json}`);
    if (brief.edps[0]) {
      console.log(`\nTop EDP (intensity ${brief.edps[0].intensity}/10): ${brief.edps[0].pain}`);
      console.log(`  poke-the-bear: ${brief.edps[0].pokeTheBear}`);
    }
  } else {
    console.log(`\nDone. ${brief.clusters.length} offer clusters from ${brief.signalCount} signals.`);
    console.log(`  brief:  ${md}`);
    console.log(`  data:   ${json}`);
    if (brief.clusters[0]) {
      console.log(`\nTop opportunity: ${brief.clusters[0].pain}`);
      console.log(
        `  -> lead magnet: ${brief.clusters[0].leadMagnet.name} (${brief.clusters[0].leadMagnet.format})`
      );
    }
  }
}

main().catch((e) => {
  console.error("ERROR:", e.message);
  process.exit(1);
});
