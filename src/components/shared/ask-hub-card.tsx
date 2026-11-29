"use client";

/**
 * Ask Hub card (Phase 6, D71-73) — chat-style AI assistant over the
 * caller's live department / platform data.
 *
 * Admins (dept_admin, super_admin) get the Q&A chat: questions are POSTed
 * to /api/ai/ask which grounds the answer in a server-built JSON context
 * pack. Teachers cannot use the chat (the API is admin-only) — for them
 * this card renders the "Workload insight" action (POST /api/ai/compose,
 * mode "workload") which is also available to dept_admins.
 *
 * Self-contained: fetches with relative paths + same-origin cookies and
 * parses the { success, data } envelope directly (no api-client wrapper —
 * AI calls can legitimately take >15s and api-client hard-caps at 15s).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Sparkles,
  SendHorizontal,
  Loader2,
  AlertCircle,
  Gauge,
  X,
  MessageCircleQuestion,
  Building2,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";

export interface AskHubCardProps {
  role: "dept_admin" | "super_admin" | "teacher";
  departmentName?: string;
}

interface Exchange {
  id: number;
  question: string;
  answer: string;
}

type Envelope<T> = { success: true; data: T } | { success: false; error: string };

/** Envelope-aware fetch for the AI endpoints (LLM calls can be slow). */
async function fetchEnvelope<T>(
  path: string,
  init?: RequestInit,
  timeoutMs = 120_000
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      credentials: "same-origin",
      ...init,
      signal: controller.signal,
    });
    const json = (await res.json().catch(() => null)) as Envelope<T> | null;
    if (!json) {
      throw new Error("Server is unreachable. Please try again.");
    }
    if (!json.success) {
      throw new Error(json.error || "Request failed");
    }
    return json.data;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("The AI took too long to respond. Please try again.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

const askPost = (question: string) =>
  fetchEnvelope<{ answer: string; dataDate: string }>("/api/ai/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  });

const workloadPost = () =>
  fetchEnvelope<{ text: string; mode: string }>("/api/ai/compose", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "workload", topic: "", tone: "formal" }),
  });

/* Inline destructive error panel (no toast dependency). */
function InlineError({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

export default function AskHubCard({ role, departmentName }: AskHubCardProps) {
  const isTeacher = role === "teacher";
  const isSuper = role === "super_admin";

  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [workloadText, setWorkloadText] = useState<string | null>(null);
  const [workloadPending, setWorkloadPending] = useState(false);
  const [workloadError, setWorkloadError] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const nextIdRef = useRef(1);
  const inputRef = useRef<HTMLInputElement>(null);

  /* Load the 6 question hints once for admin roles. */
  useEffect(() => {
    if (isTeacher) return;
    let alive = true;
    fetchEnvelope<{ suggestions: string[] }>("/api/ai/ask", { method: "GET" }, 20_000)
      .then((d) => {
        if (alive) setSuggestions(d.suggestions ?? []);
      })
      .catch(() => {
        /* hints are optional chrome — a failure leaves the chat usable */
      });
    return () => {
      alive = false;
    };
  }, [isTeacher]);

  /* Keep the newest exchange in view. */
  useEffect(() => {
    const viewport = scrollRef.current?.querySelector<HTMLElement>(
      "[data-radix-scroll-area-viewport]"
    );
    viewport?.scrollTo({ top: viewport.scrollHeight });
  }, [exchanges, pending, error]);

  const send = useCallback(async () => {
    const question = input.trim();
    if (!question || pending) return;
    setInput("");
    setError(null);
    setPending(true);
    try {
      const data = await askPost(question);
      setExchanges((prev) =>
        [...prev, { id: nextIdRef.current++, question, answer: data.answer }].slice(-6)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      // restore the question so the user does not retype it
      setInput(question);
    } finally {
      setPending(false);
    }
  }, [input, pending]);

  const runWorkload = useCallback(async () => {
    if (workloadPending) return;
    setWorkloadError(null);
    setWorkloadPending(true);
    try {
      const data = await workloadPost();
      setWorkloadText(data.text);
    } catch (err) {
      setWorkloadError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setWorkloadPending(false);
    }
  }, [workloadPending]);

  return (
    <Card className="rounded-2xl border shadow-sm">
      <CardHeader className="gap-3 p-4 pb-0 sm:p-6 sm:pb-0">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-md"
              aria-hidden="true"
            >
              <Sparkles className="size-5" />
            </span>
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold leading-tight sm:text-lg">
                Ask Hub
                <Badge
                  variant="outline"
                  className="gap-1 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                >
                  {isSuper ? (
                    <>
                      <Building2 className="size-3" aria-hidden="true" />
                      Platform-wide
                    </>
                  ) : (
                    departmentName ?? "Department"
                  )}
                </Badge>
              </h3>
              <p className="text-xs text-muted-foreground sm:text-sm">
                AI assistant over your live data
              </p>
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 p-4 pt-4 sm:p-6 sm:pt-4">
        {!isTeacher && (
          <>
            {/* Q&A thread */}
            <div ref={scrollRef}>
              <ScrollArea className="max-h-72 pr-3 [&_[data-radix-scroll-area-viewport]]:max-h-72">
                <div className="space-y-3 pr-1">
                  {exchanges.length === 0 && !pending && !error && (
                    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed py-8 text-center">
                      <MessageCircleQuestion
                        className="size-8 text-muted-foreground/60"
                        aria-hidden="true"
                      />
                      <p className="max-w-xs text-sm text-muted-foreground">
                        Ask anything about your {isSuper ? "platform" : "department"} —
                        attendance, results, schedule load. Answers come from live
                        data only.
                      </p>
                    </div>
                  )}

                  {exchanges.map((ex) => (
                    <div key={ex.id} className="space-y-2">
                      <div className="flex justify-end">
                        <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm text-primary-foreground shadow-sm">
                          {ex.question}
                        </p>
                      </div>
                      <div className="flex justify-start">
                        <p className="max-w-[92%] whitespace-pre-wrap rounded-2xl rounded-bl-md border bg-muted/50 px-3.5 py-2.5 text-sm leading-relaxed">
                          {ex.answer}
                        </p>
                      </div>
                    </div>
                  ))}

                  {pending && (
                    <div className="flex justify-start">
                      <div className="flex items-center gap-2 rounded-2xl rounded-bl-md border bg-muted/50 px-3.5 py-2.5 text-sm text-muted-foreground">
                        <Loader2 className="size-4 animate-spin text-emerald-600" aria-hidden="true" />
                        Analyzing your data…
                      </div>
                    </div>
                  )}

                  {error && <InlineError message={error} />}
                </div>
              </ScrollArea>
            </div>

            {/* Suggestion chips */}
            {suggestions.length > 0 && (
              <div className="flex flex-wrap gap-2" aria-label="Suggested questions">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setInput(s);
                      inputRef.current?.focus();
                    }}
                    className="rounded-full border bg-emerald-500/5 px-3 py-1.5 text-left text-xs text-emerald-800 transition-colors hover:bg-emerald-500/15 dark:text-emerald-300 sm:text-[13px]"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            {/* Input row — Enter to send */}
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <Input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="e.g. Which course has the lowest attendance?"
                maxLength={500}
                className="h-11 flex-1 sm:h-10"
                aria-label="Ask a question about your data"
              />
              <Button
                type="submit"
                size="icon"
                disabled={pending || !input.trim()}
                className="size-11 shrink-0 sm:size-10"
                aria-label="Send question"
              >
                {pending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <SendHorizontal className="size-4" aria-hidden="true" />
                )}
              </Button>
            </form>
          </>
        )}

        {isTeacher && (
          <p className="rounded-xl border border-dashed p-3 text-sm text-muted-foreground">
            Q&amp;A analytics is available to department and platform admins. You can
            still generate a workload insight below.
          </p>
        )}

        {/* Workload insight (teacher + dept_admin only) */}
        {role !== "super_admin" && (
          <div className="space-y-2 border-t pt-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium">Workload insight</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void runWorkload()}
                disabled={workloadPending}
                className="h-9 gap-1.5"
              >
                {workloadPending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Gauge className="size-4 text-emerald-600" aria-hidden="true" />
                )}
                {isTeacher ? "My workload" : "Department balance"}
              </Button>
            </div>

            {workloadError && <InlineError message={workloadError} />}

            {workloadText && (
              <div className="relative rounded-xl border border-emerald-600/30 bg-emerald-500/5 p-3 pr-9">
                <button
                  type="button"
                  onClick={() => setWorkloadText(null)}
                  className="absolute right-2 top-2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  aria-label="Dismiss workload insight"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-emerald-900 dark:text-emerald-200">
                  {workloadText}
                </p>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
