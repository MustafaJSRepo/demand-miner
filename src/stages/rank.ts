import { truncate } from "../util";
import type { SampledSignal, Signal } from "../types";

// Comments weighted heavily on purpose: a high-comment, low-score thread is a
// dogpile of shared pain (the reddit-find / EDP insight). Note the free Reddit
// actor returns no counts, so this mainly sorts HN and the paid Reddit actor.
export function engagementOf(s: Signal): number {
  return (
    (s.engagement.score || 0) +
    (s.engagement.reactions || 0) +
    3 * (s.engagement.comments || 0)
  );
}

// Round-robin across sources so no single source monopolizes the top of the
// list the LLM anchors on. Each source is sorted by its own engagement first.
export function balanceBySource(signals: Signal[], cap: number): Signal[] {
  const groups = new Map<string, Signal[]>();
  for (const s of signals) {
    if (!groups.has(s.source)) groups.set(s.source, []);
    groups.get(s.source)!.push(s);
  }
  for (const arr of groups.values())
    arr.sort((a, b) => engagementOf(b) - engagementOf(a));

  const lists = [...groups.values()];
  const out: Signal[] = [];
  let i = 0;
  while (out.length < cap && lists.some((l) => l.length)) {
    const list = lists[i % lists.length];
    if (list.length) out.push(list.shift()!);
    i++;
  }
  return out;
}

export function sourceCountsOf(signals: Signal[]): Record<string, number> {
  const c: Record<string, number> = {};
  for (const s of signals) c[s.source] = (c[s.source] || 0) + 1;
  return c;
}

export function compactSignals(balanced: Signal[]): string {
  return balanced
    .map((s, i) => {
      const eng = s.engagement.score ?? s.engagement.reactions ?? "?";
      const com = s.engagement.comments ?? "?";
      const where = s.community ? ` ${s.community}` : "";
      const body = (s.title ? s.title + " - " : "") + s.text;
      return `[${i}] (${s.source}${where} | score:${eng} comments:${com}) ${truncate(body, 280)}`;
    })
    .join("\n");
}

export function sampledOf(balanced: Signal[]): SampledSignal[] {
  return balanced.map((s) => ({
    source: s.source,
    community: s.community,
    url: s.url,
    score: s.engagement.score ?? s.engagement.reactions,
    comments: s.engagement.comments,
    text: truncate((s.title ? s.title + " - " : "") + s.text, 240),
  }));
}

// Resolve LLM-returned signal indexes ("12") back to their real urls.
export function resolveSources(sources: string[], balanced: Signal[]): string[] {
  return (sources || []).map((idx: any) => {
    const n = parseInt(String(idx), 10);
    return balanced[n]?.url || String(idx);
  });
}
