"use client";

import { useSyncExternalStore } from "react";

const MINUTE = 60_000;

function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, MINUTE / 4);
  return () => clearInterval(timer);
}

/** The current time, rounded to the minute so it doesn't re-render more. */
export function useNow(): number {
  return useSyncExternalStore(
    subscribe,
    () => Math.floor(Date.now() / MINUTE) * MINUTE,
    () => 0,
  );
}

/** Today's UTC date, which is what the backend uses for loans. */
export function useToday(): string {
  return new Date(useNow()).toISOString().slice(0, 10);
}
