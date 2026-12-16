"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { type ImportState, eventImport } from "@/lib/event";

const POLL_MS = 6000;
const SLOW_AFTER_MS = 4 * 60_000; // after this long we say the import is taking unusually long

/**
 * Starts an import ("Get events") and follows the run until it ends. `onFinished` is called once when a run that
 * was going has ended (status succeeded, partial or failed). Polls every 6 seconds while a run is active.
 */
export function useEventImport(onFinished: (state: ImportState) => void) {
  const [state, setState] = useState<ImportState | null>(null);
  const [starting, setStarting] = useState(false);
  const [slow, setSlow] = useState(false);
  const done = useRef(onFinished);
  done.current = onFinished;
  const wasRunning = useRef(false);

  const apply = useCallback((s: ImportState) => {
    setState(s);
    if (wasRunning.current && !s.running) done.current(s);
    wasRunning.current = s.running;
  }, []);

  useEffect(() => {
    let cancelled = false;
    eventImport.status().then((s) => !cancelled && apply(s), () => !cancelled && setState(null));
    return () => {
      cancelled = true;
    };
  }, [apply]);

  const running = !!state?.running;
  useEffect(() => {
    if (!running) {
      setSlow(false);
      return;
    }
    const slowTimer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    const timer = setInterval(() => {
      eventImport.status().then(apply, () => {});
    }, POLL_MS);
    return () => {
      clearInterval(timer);
      clearTimeout(slowTimer);
    };
  }, [running, apply]);

  /** Throws the server's message (for example the 429 "updated recently") so the caller can show it. */
  const start = useCallback(
    async (limit: number | null) => {
      setStarting(true);
      try {
        const s = await eventImport.start(limit);
        wasRunning.current = true; // we started it: report when it ends, even if the first answer is already "done"
        apply(s);
      } finally {
        setStarting(false);
      }
    },
    [apply],
  );

  return { state, starting, importing: running || starting, slow, start };
}
