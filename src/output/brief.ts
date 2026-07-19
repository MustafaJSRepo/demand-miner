import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { slugify } from "../util";
import type { AnyBrief, Brief, MessageBrief } from "../types";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = join(__dirname, "..", "..", "outputs");

export function writeBrief(b: AnyBrief): { md: string; json: string } {
  mkdirSync(OUT, { recursive: true });
  const stamp = b.generatedAt.replace(/[:.]/g, "-");
  const base = `${slugify(b.query)}-${b.kind}-${stamp}`;
  const jsonPath = join(OUT, base + ".json");
  const mdPath = join(OUT, base + ".md");
  writeFileSync(jsonPath, JSON.stringify(b, null, 2));
  writeFileSync(mdPath, b.kind === "messages" ? renderMessageMd(b) : renderOfferMd(b));
  return { md: mdPath, json: jsonPath };
}

function header(b: AnyBrief, title: string): string[] {
  const breakdown = Object.entries(b.sourceCounts || {})
    .map(([k, v]) => `${k} ${v}`)
    .join(", ");
  return [
    `# ${title}: ${b.query}`,
    "",
    `Generated ${b.generatedAt} | ${b.signalCount} signals (${breakdown})`,
    "",
  ];
}

function renderOfferMd(b: Brief): string {
  const L: string[] = header(b, "Demand Mining Brief");
  L.push(`## Summary`, "", b.summary, "");
  b.clusters.forEach((c, i) => {
    L.push(`## ${i + 1}. ${c.pain}`, "");
    L.push(`**Desired outcome:** ${c.desiredOutcome}`);
    L.push(`**Demand:** ~${c.evidenceCount} signals, engagement ~${c.engagementScore}`, "");
    L.push(
      `**Lead magnet:** ${c.leadMagnet.name} (${c.leadMagnet.format}) - ${c.leadMagnet.whyItWorks}`
    );
    L.push(`**Front-end offer:** ${c.frontEndOffer.name} - ${c.frontEndOffer.description}`, "");
    if (c.verbatims?.length) {
      L.push(`Verbatim:`);
      c.verbatims.forEach((v) => L.push(`> ${v}`));
      L.push("");
    }
    if (c.sources?.length) {
      L.push(`Sources:`);
      c.sources.forEach((s) => L.push(`- ${s}`));
      L.push("");
    }
  });
  return L.join("\n");
}

function renderMessageMd(b: MessageBrief): string {
  const L: string[] = header(b, "Message Mining Brief");
  L.push(`Frameworks: EDP (Jordan Crawford), poke-the-bear (Josh Braun).`, "");
  L.push(`## Summary`, "", b.summary, "");
  b.edps.forEach((e, i) => {
    L.push(`## EDP ${i + 1} — ${e.pain}`, "");
    L.push(`**Who feels it:** ${e.whoFeelsIt}  |  **Intensity:** ${e.intensity}/10`, "");
    L.push(`**Poke-the-bear:** ${e.pokeTheBear}`, "");
    if (e.hooks?.length) {
      L.push(`**Hooks:**`);
      e.hooks.forEach((h) => L.push(`- ${h}`));
      L.push("");
    }
    if (e.exactLanguage?.length) {
      L.push(`Exact language:`);
      e.exactLanguage.forEach((q) => L.push(`> ${q}`));
      L.push("");
    }
    if (e.sources?.length) {
      L.push(`Sources:`);
      e.sources.forEach((s) => L.push(`- ${s}`));
      L.push("");
    }
  });
  return L.join("\n");
}
