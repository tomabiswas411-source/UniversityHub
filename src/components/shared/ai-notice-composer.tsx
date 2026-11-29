"use client";

/**
 * AI notice composer (Phase 6, D74-75) — a self-contained "AI Draft"
 * dialog that asks /api/ai/compose (mode "notice") for a publish-ready
 * notice draft, then hands the editable title/body to the host notice
 * form via the clipboard. Works for both dept_admin (department notices)
 * and teacher (class notices) — the server enforces the roles.
 *
 * The host panel only needs to render <AiNoticeComposer /> in its Notices
 * tab header area; all state lives inside this component.
 */

import { useCallback, useEffect, useState } from "react";
import {
  Sparkles,
  Loader2,
  AlertCircle,
  Copy,
  Check,
  FileText,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Tone = "formal" | "friendly" | "urgent";
type Language = "en" | "bn";

export interface AiNoticeComposerProps {
  /** Initial tone for generated drafts (default "formal"). */
  tone?: Tone;
}

type Envelope<T> = { success: true; data: T } | { success: false; error: string };

const TONE_LABELS: Record<Tone, string> = {
  formal: "Formal",
  friendly: "Friendly",
  urgent: "Urgent",
};

/** Envelope-aware POST — AI calls can be slow, so no 15s client cap. */
async function composeRequest<T>(
  body: Record<string, unknown>,
  timeoutMs = 120_000
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch("/api/ai/compose", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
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

export default function AiNoticeComposer({ tone = "formal" }: AiNoticeComposerProps) {
  const [open, setOpen] = useState(false);

  const [tone_, setTone] = useState<Tone>(tone);
  const [topic, setTopic] = useState("");
  const [language, setLanguage] = useState<Language>("en");
  const [extra, setExtra] = useState("");

  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [draftTitle, setDraftTitle] = useState("");
  const [draftBody, setDraftBody] = useState("");

  const [copied, setCopied] = useState<"title" | "body" | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  /* Fresh error state on every open; drafts survive a re-open on purpose. */
  useEffect(() => {
    if (open) {
      setError(null);
      setCopyError(null);
    }
  }, [open]);

  /* Clear the transient "Copied" tick. */
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const generate = useCallback(async () => {
    if (!topic.trim() || pending) return;
    setPending(true);
    setError(null);
    try {
      const data = await composeRequest<{
        title: string;
        body: string;
        mode: string;
      }>({
        mode: "notice",
        topic: topic.trim(),
        tone: tone_,
        language,
        extra: extra.trim(),
      });
      setDraftTitle(data.title);
      setDraftBody(data.body);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setPending(false);
    }
  }, [topic, pending, tone_, language, extra]);

  const copyField = useCallback(async (which: "title" | "body") => {
    const text = which === "title" ? draftTitle : draftBody;
    try {
      await navigator.clipboard.writeText(text);
      setCopyError(null);
      setCopied(which);
    } catch {
      setCopied(null);
      setCopyError(
        "Copy failed — your browser blocked clipboard access. Select the text manually."
      );
    }
  }, [draftTitle, draftBody]);

  const copyBtn = (which: "title" | "body") => (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="h-8 gap-1.5"
      onClick={() => void copyField(which)}
      disabled={!(which === "title" ? draftTitle : draftBody).trim()}
      aria-label={`Copy ${which === "title" ? "title" : "body"}`}
    >
      {copied === which ? (
        <Check className="size-3.5 text-emerald-600" aria-hidden="true" />
      ) : (
        <Copy className="size-3.5" aria-hidden="true" />
      )}
      {copied === which ? "Copied" : "Copy"}
    </Button>
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" className="h-10 gap-1.5 rounded-xl px-3 sm:h-9">
          <Sparkles className="size-4" aria-hidden="true" />
          AI Draft
        </Button>
      </DialogTrigger>

      <DialogContent className="max-h-[92vh] gap-4 overflow-y-auto p-4 sm:max-w-lg sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
            <span
              className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"
              aria-hidden="true"
            >
              <FileText className="size-4" />
            </span>
            AI Notice Composer
          </DialogTitle>
          <DialogDescription>
            Describe the notice topic — AI drafts a title and body you can copy
            into the notice form.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ai-notice-mode">Mode</Label>
              <Select value="notice" disabled>
                <SelectTrigger id="ai-notice-mode" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="notice">Notice draft</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ai-notice-tone">Tone</Label>
              <Select
                value={tone_}
                onValueChange={(v) => {
                  if (v === "formal" || v === "friendly" || v === "urgent") {
                    setTone(v);
                  }
                }}
              >
                <SelectTrigger id="ai-notice-tone" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(TONE_LABELS) as Tone[]).map((t) => (
                    <SelectItem key={t} value={t}>
                      {TONE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ai-notice-topic">Topic</Label>
            <Input
              id="ai-notice-topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Midterm exam schedule for next week"
              maxLength={300}
              className="h-11 sm:h-10"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ai-notice-language">Language</Label>
            <Select
              value={language}
              onValueChange={(v) => {
                if (v === "en" || v === "bn") setLanguage(v);
              }}
            >
              <SelectTrigger id="ai-notice-language" className="w-full sm:w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="en">English</SelectItem>
                <SelectItem value="bn">বাংলা</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ai-notice-extra">Extra context (optional)</Label>
            <Textarea
              id="ai-notice-extra"
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
              placeholder="Dates, venues, instructions the draft must include…"
              maxLength={500}
              className="min-h-20"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <Button
            type="button"
            onClick={() => void generate()}
            disabled={!topic.trim() || pending}
            className="h-11 w-full gap-2 sm:h-10"
          >
            {pending ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Drafting…
              </>
            ) : (
              <>
                <Sparkles className="size-4" aria-hidden="true" />
                {draftTitle ? "Regenerate draft" : "Generate draft"}
              </>
            )}
          </Button>
        </div>

        {/* Editable draft result */}
        {draftTitle && (
          <div className="space-y-3.5 border-t pt-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ai-notice-title">Title</Label>
                {copyBtn("title")}
              </div>
              <Textarea
                id="ai-notice-title"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                rows={2}
                className="min-h-16"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ai-notice-body">Body</Label>
                {copyBtn("body")}
              </div>
              <Textarea
                id="ai-notice-body"
                value={draftBody}
                onChange={(e) => setDraftBody(e.target.value)}
                rows={8}
                className="max-h-64 overflow-y-auto"
              />
            </div>
            {copyError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{copyError}</span>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Paste into the notice form to publish.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export { AiNoticeComposer };
