"use client";

import { useState } from "react";

/** Asks once more, in place, before doing something that can't be undone. */
export function ConfirmButton({
  label,
  confirmLabel,
  disabled,
  onConfirm,
}: {
  label: string;
  confirmLabel: string;
  disabled?: boolean;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button
        className="button button-quiet"
        disabled={disabled}
        onClick={() => setAsking(true)}
      >
        {label}
      </button>
    );
  }
  return (
    <span className="flex gap-2">
      <button
        className="button bg-rose-700 text-white hover:bg-rose-800"
        disabled={disabled}
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </button>
      <button className="button button-quiet" onClick={() => setAsking(false)}>
        Keep
      </button>
    </span>
  );
}
