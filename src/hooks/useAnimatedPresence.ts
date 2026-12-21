"use client";

import { useEffect, useState } from "react";

/**
 * Keeps an overlay mounted briefly after `open` flips to `false` so a short
 * CSS exit animation can play cleanly, while skipping the delay immediately
 * when the user prefers reduced motion.
 */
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
