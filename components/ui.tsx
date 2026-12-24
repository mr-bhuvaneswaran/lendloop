import type { ReactNode } from "react";

const tones = {
  good: "bg-emerald-100 text-emerald-900",
  wait: "bg-amber-100 text-amber-900",
  bad: "bg-rose-100 text-rose-900",
  plain: "bg-stone-100 text-stone-700",
} as const;

export type Tone = keyof typeof tones;

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function Loading() {
  return (
    <p role="status" className="py-8 text-center text-sm text-muted">
      Loading…
    </p>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-line py-10 text-center text-sm text-muted">
      {children}
    </p>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-sm text-rose-700">
      {children}
    </p>
  );
}

export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className="mb-5 text-2xl font-semibold">{children}</h1>;
}
