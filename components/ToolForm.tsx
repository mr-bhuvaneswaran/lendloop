"use client";

import { useState, type FormEvent } from "react";
import type { Doc } from "@/convex/_generated/dataModel";
import { categoryLabels, conditionLabels } from "@/lib/labels";
import { useAction } from "@/lib/useAction";
import { ErrorText } from "./ui";

export type ToolValues = Pick<
  Doc<"tools">,
  "name" | "category" | "condition" | "description"
>;

const blank: ToolValues = {
  name: "",
  category: "power-tools",
  condition: "good",
  description: "",
};

export function ToolForm({
  initial = blank,
  submitLabel,
  onSubmit,
  onClose,
}: {
  initial?: ToolValues;
  submitLabel: string;
  onSubmit: (values: ToolValues) => Promise<unknown>;
  onClose: () => void;
}) {
  const [values, setValues] = useState(initial);
  const { busy, error, run } = useAction();
  const change = (update: Partial<ToolValues>) =>
    setValues((current) => ({ ...current, ...update }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await run(() => onSubmit(values))) onClose();
  }

  return (
    <form onSubmit={submit} className="card space-y-4">
      <label className="block text-sm">
        Name
        <input
          className="field mt-1"
          required
          maxLength={80}
          value={values.name}
          onChange={(e) => change({ name: e.target.value })}
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          Category
          <select
            className="field mt-1"
            value={values.category}
            onChange={(e) =>
              change({ category: e.target.value as ToolValues["category"] })
            }
          >
            {Object.entries(categoryLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          Condition
          <select
            className="field mt-1"
            value={values.condition}
            onChange={(e) =>
              change({ condition: e.target.value as ToolValues["condition"] })
            }
          >
            {Object.entries(conditionLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-sm">
        Description
        <textarea
          className="field mt-1"
          required
          rows={3}
          maxLength={500}
          value={values.description}
          onChange={(e) => change({ description: e.target.value })}
        />
      </label>
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <button className="button button-main" disabled={busy}>
          {busy ? "Saving…" : submitLabel}
        </button>
        <button type="button" className="button button-quiet" onClick={onClose}>
          Close
        </button>
      </div>
    </form>
  );
}
