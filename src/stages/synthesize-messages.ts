import { llmStructured } from "../llm";
import {
  balanceBySource,
  compactSignals,
  resolveSources,
  sampledOf,
  sourceCountsOf,
} from "./rank";
import type { EDP, ExpandResult, MessageBrief, Signal, SourceName } from "../types";

// Playbook B: message mining. Frameworks referenced (our own implementation):
// - EDP (existential data point): Jordan Crawford
// - poke-the-bear question: Josh Braun

const strArr = { type: "array", items: { type: "string" } };
const EDP_SCHEMA = {
  type: "object",
  properties: {
    edps: {
      type: "array",
      items: {
        type: "object",
        properties: {
          pain: { type: "string" },
          whoFeelsIt: { type: "string" },
          intensity: { type: "integer" },
          exactLanguage: strArr,
          pokeTheBear: { type: "string" },
          hooks: strArr,
          sources: strArr,
        },
        required: [
          "pain",
          "whoFeelsIt",
          "intensity",
          "exactLanguage",
          "pokeTheBear",
          "hooks",
          "sources",
        ],
      },
    },
    summary: { type: "string" },
  },
  required: ["edps", "summary"],
};

export async function synthesizeMessages(
  query: string,
  ex: ExpandResult,
  signals: Signal[],
  sourcesUsed: SourceName[]
): Promise<MessageBrief> {
  const sourceCounts = sourceCountsOf(signals);
  const balanced = balanceBySource(signals, 140);
  const compact = compactSignals(balanced);
  const sourcesLine = Object.entries(sourceCounts)
    .map(([k, v]) => `${k} (${v})`)
    .join(", ");

  const system =
    "You are a GTM message strategist. From raw demand signals mined from a market, extract the strongest existential data points (EDPs): the deepest, most emotionally charged pains a buyer feels right now, in their own words. For each EDP, capture the exact language they use, score its intensity, write a single poke-the-bear question that makes the prospect confront the pain, and give cold-outbound hooks. A poke-the-bear question is a short, non-salesy question that surfaces a pain the prospect has not fully admitted to themselves. Output STRICT JSON only.";

  const user = `Market query: "${query}"
ICP: ${ex.icp}

Signals come from multiple sources: ${sourcesLine}. Comments carry the richest pain language (many people describing the same pain their own way). Prefer signals whose community and author match the ICP. Use their EXACT words.

Signals (index | source/community | engagement | text):
${compact}

Produce 4-7 EDPs, strongest first. For each:
- pain: the existential pain in one sentence, framed as what they are really frustrated by or afraid of (not a feature gap)
- whoFeelsIt: the role or persona who feels it most
- intensity: 1-10, how existential/urgent/emotionally charged this pain is
- exactLanguage: 2-4 verbatim quotes pulled from the signals (their words, for copy)
- pokeTheBear: ONE short question that makes the prospect confront this pain (provocative, specific, zero sales pitch)
- hooks: 1-3 cold email subject-line or opening-line angles built from this pain
- sources: 2-4 signal indexes as strings (e.g. "12"), referencing the [index] tags
Only use pains actually supported by the signals. Do not invent. Also give a 3-4 sentence summary of where the sharpest, most current pain is and which EDP to lead messaging with.`;

  const out = await llmStructured<{ edps: EDP[]; summary: string }>(
    system,
    user,
    {
      name: "record_message_brief",
      description: "Record the EDP / message-mining brief.",
      input_schema: EDP_SCHEMA,
    },
    7000
  );

  for (const e of out.edps || []) {
    e.sources = resolveSources(e.sources, balanced);
  }

  return {
    kind: "messages",
    query,
    generatedAt: new Date().toISOString(),
    sourcesUsed,
    signalCount: signals.length,
    sourceCounts,
    expand: ex,
    edps: out.edps || [],
    summary: out.summary || "",
    sampled: sampledOf(balanced),
  };
}
