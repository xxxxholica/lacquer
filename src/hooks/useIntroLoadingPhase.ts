"use client";

import { useEffect, useRef, useState } from "react";

export type IntroLoadingPhase = "holding" | "fading" | "done";

const INTRO_DWELL_MS = 650;
const INTRO_FADE_MS = 260;

interface UseIntroLoadingPhaseOptions {
  isReady: boolean;
  /** クライアント初回マウント時のみ評価するイントロ省略判定 */
  shouldSkipInitially?: () => boolean;
}

/** ハイドレーション不一致を避けるため視覚効果軽減をマウント後に評価するイントロ遷移フック。 */
export function useIntroLoadingPhase({
  isReady,
  shouldSkipInitially,
}: UseIntroLoadingPhaseOptions): IntroLoadingPhase {
  const [phase, setPhase] = useState<IntroLoadingPhase>(() => {
    if (typeof window === "undefined") return "holding";
    return shouldSkipInitially?.() ? "done" : "holding";
  });
  const mountedAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (mountedAtRef.current === null) {
      mountedAtRef.current = Date.now();
    }
    if (phase === "done") return;

    if (phase === "holding") {
      if (!isReady) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const timer = window.setTimeout(() => {
          setPhase("done");
        }, 0);
        return () => window.clearTimeout(timer);
      }
      const elapsed = Date.now() - mountedAtRef.current;
      const remaining = Math.max(0, INTRO_DWELL_MS - elapsed);
      const timer = window.setTimeout(() => {
        setPhase("fading");
      }, remaining);
      return () => window.clearTimeout(timer);
    }

    const timer = window.setTimeout(() => {
      setPhase("done");
    }, INTRO_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [phase, isReady]);

  return phase;
}
