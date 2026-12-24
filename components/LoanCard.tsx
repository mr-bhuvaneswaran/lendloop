"use client";

import type { ReactNode } from "react";
import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { describeEvent, formatDate, loanLabels } from "@/lib/labels";
import { useNow, useToday } from "@/lib/useNow";
import { Badge, type Tone } from "./ui";

export type Loan = FunctionReturnType<typeof api.loans.listIncoming>[number];

const tones: Record<Loan["status"], Tone> = {
  pending: "wait",
  approved: "good",
  declined: "bad",
  cancelled: "plain",
  returned: "plain",
};

export function LoanCard({
  loan,
  people,
  children,
}: {
  loan: Loan;
  people: string;
  children?: ReactNode;
}) {
  const now = useNow();
  const today = useToday();
  const late = loan.status === "approved" && loan.endDate < today;
  return (
    <article className="card space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-medium break-words">{loan.toolName}</h2>
          <p className="text-sm text-muted">
            {people} · {formatDate(loan.startDate)} to{" "}
            {formatDate(loan.endDate)}
          </p>
        </div>
        {late ? (
          <Badge tone="bad">Overdue</Badge>
        ) : (
          <Badge tone={tones[loan.status]}>{loanLabels[loan.status]}</Badge>
        )}
      </div>
      {loan.activity.length > 0 && (
        <ul aria-label="Recent messages" className="text-xs text-muted">
          {loan.activity.map((event) => (
            <li key={event._id}>{describeEvent(event, now)}</li>
          ))}
        </ul>
      )}
      {children}
    </article>
  );
}
