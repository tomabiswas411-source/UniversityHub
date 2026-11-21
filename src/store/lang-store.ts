"use client";

/**
 * Language preference store (Phase 5, D62-64) — Bengali/English toggle,
 * persisted per signed-in user in localStorage (`uh_lang_{userId}`).
 * Device-level persistence keeps this dependency-free and instant; the
 * auth store supplies the user id so two accounts on one device keep
 * their own language.
 */

import { create } from "zustand";
import { tr, type Lang, type TKey } from "@/lib/i18n";

const PREFIX = "uh_lang_";

interface LangState {
 lang: Lang;
 /** Load the stored preference for a user (defaults to English). */
 hydrateFor: (userId: string | null | undefined) => void;
 /** Switch language and persist for the current user. */
 setLang: (lang: Lang, userId?: string | null) => void;
}

export const useLangStore = create<LangState>((set) => ({
 lang: "en",
 hydrateFor: (userId) => {
 let stored: string | null = null;
 try {
 stored = typeof window !== "undefined" ? window.localStorage.getItem(`${PREFIX}${userId ?? "anon"}`) : null;
 } catch {
 /* storage unavailable */
 }
 set({ lang: stored === "bn" ? "bn" : "en" });
 },
 setLang: (lang, userId) => {
 try {
 if (typeof window !== "undefined") {
 window.localStorage.setItem(`${PREFIX}${userId ?? "anon"}`, lang);
 }
 } catch {
 /* ignore */
 }
 set({ lang });
 },
}));

/** Selector hook: a stable translate function bound to the active language. */
export function useT(): (key: TKey) => string {
 const lang = useLangStore((s) => s.lang);
 return (key: TKey) => tr(lang, key);
}
