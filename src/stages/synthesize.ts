import { llmStructured } from "../llm";
import {
  balanceBySource,
  compactSignals,
  resolveSources,
  sampledOf,
  sourceCountsOf,
} from "./rank";
import type { Brief, ExpandResult, PainCluster, Signal, SourceName } from "../types";

const strArr = { type: "array", items: { type: "string" } };
const SYNTH_SCHEMA = {
  type: "object",
  properties: {
    clusters: {
      type: "array",
      items: {
        type: "object",
        properties: {
          pain: { type: "string" },
          desiredOutcome: { type: "string" },
          evidenceCount: { type: "integer" },
          engagementScore: { type: "integer" },
          verbatims: strArr,
          sources: strArr,
          leadMagnet: {
            type: "object",
            properties: {
              name: { type: "string" },
              format: { type: "string" },
              whyItWorks: { type: "string" },
            },
            required: ["name", "format", "whyItWorks"],
          },
          frontEndOffer: {
            type: "object",
            properties: {
              name: { type: "string" },
              description: { type: "string" },
            },
            required: ["name", "description"],
          },
        },
        required: [
          "pain",
          "desiredOutcome",
          "evidenceCount",
          "engagementScore",
          "verbatims",
          "sources",
          "leadMagnet",
          "frontEndOffer",
        ],
      },
    },
    summary: { type: "string" },
  },
  required: ["clusters", "summary"],
};

export async function synthesize(
  query: string,
  ex: ExpandResult,
  signals: Signal[],
  sourcesUsed: SourceName[]
): Promise<Brief> {
  const sourceCounts = sourceCountsOf(signals);
  const balanced = balanceBySource(signals, 140);
  const compact = compactSignals(balanced);
  const sourcesLine = Object.entries(sourceCounts)
    .map(([k, v]) => `${k} (${v})`)
    .join(", ");

  const system =
    "You are a B2B offer strategist. You are given raw demand signals (complaints, questions, giveaway posts) mined from a market. Cluster them into the strongest painpoints, and for each propose a lead magnet (a free interactive tool or asset the market has effectively asked for) and a front-end offer. Rank by validated demand = frequency x engagement x relevance. Apply the value equation: high dream outcome, high perceived likelihood, low time delay, low effort. Output STRICT JSON only.";

  const user = `Market query: "${query}"
ICP: ${ex.icp}

Signals come from multiple sources: ${sourcesLine}. Draw evidence from ACROSS the sources, not just the highest-engagement one. When signals conflict or you must choose, prefer the ones whose community and author best match the ICP above over raw engagement numbers (engagement scales differ by source and are not comparable).

Signals (index | source/community | engagement | text):
${compact}

Produce 4-7 clusters, strongest first, ranked by validated demand. For each:
- pain: the painpoint in one sentence
- desiredOutcome: what they actually want
- evidenceCount: how many signals support this
- engagementScore: rough total engagement behind it
- verbatims: 2-4 short real quotes pulled from the signals above
- sources: 2-4 signal indexes as strings (e.g. "12"), referencing the [index] tags, spread across sources where possible
- leadMagnet: name, format (calculator/audit/template/checklist/assessment), whyItWorks (tie to the value equation)
- frontEndOffer: name, description (the paid or next-step offer this leads to)
Only use painpoints actually supported by the signals. Also give a 3-4 sentence summary of where the strongest demand is and what to build first.`;

  const out = await llmStructured<{ clusters: PainCluster[]; summary: string }>(
    system,
    user,
    {
      name: "record_offer_brief",
      description: "Record the clustered demand analysis and offer brief.",
      input_schema: SYNTH_SCHEMA,
    },
    7000
  );

  for (const c of out.clusters || []) {
    c.sources = resolveSources(c.sources, balanced);
  }

  return {
    kind: "offers",
    query,
    generatedAt: new Date().toISOString(),
    sourcesUsed,
    signalCount: signals.length,
    sourceCounts,
    expand: ex,
    clusters: out.clusters || [],
    summary: out.summary || "",
    sampled: sampledOf(balanced),
  };
}
