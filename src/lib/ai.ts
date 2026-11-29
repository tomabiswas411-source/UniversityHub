/**
 * Server-side AI helper (Phase 6, D71-75) — thin wrapper around
 * z-ai-web-dev-sdk. NEVER import this module (or the SDK) from client
 * code: the SDK resolves credentials from the server environment.
 */
import ZAI from "z-ai-web-dev-sdk";
import { ApiError } from "@/lib/session";

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Narrow the SDK's untyped completion result down to the message content. */
function extractContent(completion: unknown): string {
  if (typeof completion !== "object" || completion === null) return "";
  const choices = (completion as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return "";
  const first: unknown = choices[0];
  if (typeof first !== "object" || first === null) return "";
  const message = (first as { message?: unknown }).message;
  if (typeof message !== "object" || message === null) return "";
  const content = (message as { content?: unknown }).content;
  return typeof content === "string" ? content : "";
}

/** Remove ``` fences the model sometimes wraps answers in. */
export function stripCodeFences(text: string): string {
  return text
    .replace(/^\s*```[a-zA-Z]*\s*\n?/, "")
    .replace(/\n?```\s*$/, "")
    .trim();
}

/**
 * Extract a JSON object from a model reply. Tolerant of surrounding
 * prose/code fences: takes the first "{" … last "}" span and parses it.
 * Returns null when nothing parseable is found.
 */
export function extractJsonBlock(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * One chat completion with thinking disabled. Throws ApiError(502) with
 * the caller's chosen messages when the service fails or returns nothing.
 */
export async function askLlm(
  messages: LlmMessage[],
  opts?: { unavailableMessage?: string; emptyMessage?: string }
): Promise<string> {
  try {
    const zai = await ZAI.create();
    const completion: unknown = await zai.chat.completions.create({
      messages,
      thinking: { type: "disabled" },
    });
    const content = extractContent(completion).trim();
    if (!content) {
      throw new ApiError(
        502,
        opts?.emptyMessage ??
          "The AI service returned an empty response. Please try again."
      );
    }
    return content;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      502,
      opts?.unavailableMessage ??
        "AI service is unavailable right now. Please try again shortly."
    );
  }
}
