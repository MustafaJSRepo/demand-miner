export type SourceName = "reddit" | "hackernews" | "linkedin";

export interface Signal {
  source: SourceName;
  kind?: string; // complaint | question | giveaway | comment | discussion | review
  title?: string;
  text: string;
  url: string;
  author?: string;
  community?: string; // subreddit, etc.
  engagement: { score?: number; comments?: number; reactions?: number };
  createdAt?: string;
}

export interface ExpandResult {
  icp: string;
  keywords: string[];
  painPhrases: string[];
  subreddits: string[];
  leadMagnetSignalPhrases: string[];
  competitors: string[];
}

export interface PainCluster {
  pain: string;
  desiredOutcome: string;
  evidenceCount: number;
  engagementScore: number;
  verbatims: string[];
  sources: string[]; // resolved to urls
  leadMagnet: { name: string; format: string; whyItWorks: string };
  frontEndOffer: { name: string; description: string };
}

export interface SampledSignal {
  source: string;
  community?: string;
  url: string;
  score?: number;
  comments?: number;
  text: string;
}

export interface Brief {
  kind: "offers";
  query: string;
  generatedAt: string;
  sourcesUsed: SourceName[];
  signalCount: number;
  sourceCounts: Record<string, number>;
  expand: ExpandResult;
  clusters: PainCluster[];
  summary: string;
  sampled: SampledSignal[];
}

export type Mode = "offers" | "messages";

// Playbook B: message mining. An EDP (existential data point, per Jordan
// Crawford) is the deepest, most emotionally charged pain a buyer feels, in
// their own words. Poke-the-bear question is Josh Braun's framing.
export interface EDP {
  pain: string;
  whoFeelsIt: string;
  intensity: number; // 1-10
  exactLanguage: string[];
  pokeTheBear: string;
  hooks: string[];
  sources: string[];
}

export interface MessageBrief {
  kind: "messages";
  query: string;
  generatedAt: string;
  sourcesUsed: SourceName[];
  signalCount: number;
  sourceCounts: Record<string, number>;
  expand: ExpandResult;
  edps: EDP[];
  summary: string;
  sampled: SampledSignal[];
}

export type AnyBrief = Brief | MessageBrief;
