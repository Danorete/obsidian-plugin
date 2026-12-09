import { requestUrl } from "obsidian";
import type { ClaudeSettings } from "./settings";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

/**
 * Calls the Claude Messages API. Uses Obsidian's requestUrl, which avoids
 * browser CORS limits and works on desktop and mobile.
 */
export async function askClaude(
  settings: ClaudeSettings,
  system: string,
  messages: ChatMessage[],
  maxTokens?: number
): Promise<string> {
  if (!settings.apiKey) {
    throw new Error("Add your Anthropic API key in Settings → Claude Assistant.");
  }

  const res = await requestUrl({
    url: "https://api.anthropic.com/v1/messages",
    method: "POST",
    throw: false,
    headers: {
      "content-type": "application/json",
      "x-api-key": settings.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: settings.model,
      max_tokens: maxTokens ?? settings.maxTokens,
      system,
      messages,
    }),
  });

  if (res.status >= 400) {
    let msg = `HTTP ${res.status}`;
    try {
      msg = res.json?.error?.message ?? msg;
    } catch (_) {
      /* body was not JSON */
    }
    throw new Error(`Claude API error: ${msg}`);
  }

  const blocks: { type: string; text?: string }[] = res.json.content ?? [];
  return blocks
    .filter((b) => b.type === "text")
    .map((b) => b.text ?? "")
    .join("")
    .trim();
}

/** Pulls the first JSON object out of a reply (Claude sometimes wraps it in ```json fences). */
export function extractJson<T>(text: string): T {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("Claude did not return JSON.");
  return JSON.parse(text.slice(start, end + 1)) as T;
}
