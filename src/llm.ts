import { requestUrl } from "obsidian";
import type { PluginSettings } from "./settings";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AskOptions {
  maxTokens?: number;
  /** Ask the model for a JSON object (Ollama enforces it; Claude follows the prompt). */
  json?: boolean;
}

/** Sends a chat to the configured provider (Claude API or local Ollama) and returns the text reply. */
export async function askLLM(
  settings: PluginSettings,
  system: string,
  messages: ChatMessage[],
  opts: AskOptions = {}
): Promise<string> {
  return settings.provider === "ollama"
    ? askOllama(settings, system, messages, opts)
    : askClaude(settings, system, messages, opts);
}

async function askClaude(s: PluginSettings, system: string, messages: ChatMessage[], opts: AskOptions) {
  if (!s.apiKey) throw new Error("Add your Anthropic API key in Settings → Claude-Obsidian.");
  // requestUrl avoids browser CORS limits and works on desktop and mobile.
  const res = await requestUrl({
    url: "https://api.anthropic.com/v1/messages",
    method: "POST",
    throw: false,
    headers: {
      "content-type": "application/json",
      "x-api-key": s.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({ model: s.model, max_tokens: opts.maxTokens ?? s.maxTokens, system, messages }),
  });
  if (res.status >= 400) throw new Error(`Claude API error: ${errorMessage(res) ?? `HTTP ${res.status}`}`);
  const blocks: { type: string; text?: string }[] = res.json.content ?? [];
  return blocks.filter((b) => b.type === "text").map((b) => b.text ?? "").join("").trim();
}

async function askOllama(s: PluginSettings, system: string, messages: ChatMessage[], opts: AskOptions) {
  const base = s.ollamaUrl.replace(/\/+$/, "");
  let res;
  try {
    res = await requestUrl({
      url: `${base}/api/chat`,
      method: "POST",
      throw: false,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: s.ollamaModel,
        stream: false,
        ...(opts.json ? { format: "json" } : {}),
        options: { num_predict: opts.maxTokens ?? s.maxTokens },
        messages: [{ role: "system", content: system }, ...messages],
      }),
    });
  } catch (e) {
    throw new Error(`Could not reach Ollama at ${base}. Is it running? (${e instanceof Error ? e.message : e})`);
  }
  if (res.status === 403) {
    throw new Error("Ollama refused the request (403). Start Ollama with OLLAMA_ORIGINS=app://obsidian.md* — see README.");
  }
  if (res.status >= 400) throw new Error(`Ollama error: ${errorMessage(res) ?? `HTTP ${res.status}`}`);
  return String(res.json?.message?.content ?? "").trim();
}

function errorMessage(res: { json: any }): string | undefined {
  try {
    const e = res.json?.error;
    return typeof e === "string" ? e : e?.message;
  } catch (_) {
    return undefined; // body was not JSON
  }
}

/** Pulls the first JSON object out of a reply (models sometimes wrap it in ```json fences). */
export function extractJson<T>(text: string): T {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("The model did not return JSON. Try again or switch models.");
  return JSON.parse(text.slice(start, end + 1)) as T;
}
