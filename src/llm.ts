import Anthropic from "@anthropic-ai/sdk";
import { CONFIG } from "./config";

const client = new Anthropic({ apiKey: CONFIG.anthropicKey });

// Forces valid structured output via tool-use. The model must call the tool,
// and its `input` is already a parsed object, so there is no fragile JSON
// parsing of free text (which breaks on quotes inside verbatims).
export async function llmStructured<T>(
  system: string,
  user: string,
  tool: { name: string; description: string; input_schema: any },
  maxTokens = 6000
): Promise<T> {
  const msg = await client.messages.create({
    model: CONFIG.model,
    max_tokens: maxTokens,
    system,
    tools: [tool as any],
    tool_choice: { type: "tool", name: tool.name },
    messages: [{ role: "user", content: user }],
  });
  const block: any = msg.content.find((b: any) => b.type === "tool_use");
  if (!block) throw new Error("model did not return structured tool output");
  return block.input as T;
}

export async function llmJson<T>(
  system: string,
  user: string,
  maxTokens = 4000
): Promise<T> {
  const msg = await client.messages.create({
    model: CONFIG.model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content: user }],
  });
  const text = msg.content
    .filter((b: any) => b.type === "text")
    .map((b: any) => b.text)
    .join("\n");
  return extractJson<T>(text);
}

function extractJson<T>(text: string): T {
  let t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1].trim();
  const candidates = ["{", "["]
    .map((c) => t.indexOf(c))
    .filter((i) => i >= 0);
  const start = candidates.length ? Math.min(...candidates) : -1;
  const end = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"));
  if (start >= 0 && end > start) t = t.slice(start, end + 1);
  return JSON.parse(t) as T;
}
