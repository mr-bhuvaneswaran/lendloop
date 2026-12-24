"use client";

import { useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useAction } from "@/lib/useAction";
import { ErrorText } from "./ui";

type Props = { toolId: Id<"tools">; today: string };

export function RequestForm(props: Props) {
  const [step, setStep] = useState<"closed" | "open" | "sent">("closed");

  if (step === "sent") {
    return (
      <p role="status" className="text-sm text-leaf">
        Request sent. You can follow it under My requests.
      </p>
    );
  }
  if (step === "closed") {
    return (
      <button className="button button-quiet" onClick={() => setStep("open")}>
        Ask to borrow
      </button>
    );
  }
  return (
    <DateForm
      {...props}
      onSent={() => setStep("sent")}
      onClose={() => setStep("closed")}
    />
  );
}

function DateForm({
  toolId,
  today,
  onSent,
  onClose,
}: Props & { onSent: () => void; onClose: () => void }) {
  const request = useMutation(api.loans.request);
  const { busy, error, run } = useAction();
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await run(() => request({ toolId, startDate, endDate }))) onSent();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-muted">
          From
          <input
            className="field mt-1 text-ink"
            type="date"
            required
            min={today}
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              if (e.target.value > endDate) setEndDate(e.target.value);
            }}
          />
        </label>
        <label className="text-xs text-muted">
          Until
          <input
            className="field mt-1 text-ink"
            type="date"
            required
            min={startDate}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </label>
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <button className="button button-main" disabled={busy}>
          {busy ? "Sending…" : "Send request"}
        </button>
        <button type="button" className="button button-quiet" onClick={onClose}>
          Close
        </button>
      </div>
    </form>
  );
}
