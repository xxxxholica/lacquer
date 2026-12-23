"use client";

import { useEffect, useState } from "react";

/** 終了 CSS アニメーション完了までアンマウントを遅延させ、視覚効果軽減時は遅延を省く。 */
export function useAnimatedPresence(open: boolean, exitDurationMs = 140) {
  const [exiting, setExiting] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setExiting(false);
    } else {
      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setExiting(!reducedMotion);
    }
  }

  useEffect(() => {
    if (!exiting) return;
    const timer = window.setTimeout(() => {
      setExiting(false);
    }, exitDurationMs);
    return () => window.clearTimeout(timer);
  }, [exiting, exitDurationMs]);

  return {
    rendered: open || exiting,
    isExiting: !open && exiting,
  };
}
