"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { AvailabilityBadge } from "@/components/AvailabilityBadge";
import { ConfirmButton } from "@/components/ConfirmButton";
import { ToolForm } from "@/components/ToolForm";
import { Empty, ErrorText, Loading, PageTitle } from "@/components/ui";
import { categoryLabels, conditionLabels } from "@/lib/labels";
import { useAction } from "@/lib/useAction";
import { useToday } from "@/lib/useNow";

export default function MyListingsPage() {
  const tools = useQuery(api.tools.listMine, { today: useToday() });
  const create = useMutation(api.tools.create);
  const [adding, setAdding] = useState(false);

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <PageTitle>My listings</PageTitle>
        {!adding && (
          <button
            className="button button-main"
            onClick={() => setAdding(true)}
          >
            List a tool
          </button>
        )}
      </div>
      {adding && (
        <div className="mb-6">
          <ToolForm
            submitLabel="List it"
            onSubmit={create}
            onClose={() => setAdding(false)}
          />
        </div>
      )}
      {tools === undefined ? (
        <Loading />
      ) : tools.length === 0 ? (
        <Empty>You haven&apos;t listed a tool yet.</Empty>
      ) : (
        <ul className="space-y-3">
          {tools.map((tool) => (
            <li key={tool._id}>
              <Listing tool={tool} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

type Tool = FunctionReturnType<typeof api.tools.listMine>[number];

function Listing({ tool }: { tool: Tool }) {
  const update = useMutation(api.tools.update);
  const remove = useMutation(api.tools.remove);
  const { busy, error, run } = useAction();
  const [editing, setEditing] = useState(false);

  if (editing) {
    const { name, category, condition, description } = tool;
    return (
      <ToolForm
        initial={{ name, category, condition, description }}
        submitLabel="Save"
        onSubmit={(values) => update({ toolId: tool._id, ...values })}
        onClose={() => setEditing(false)}
      />
    );
  }
  return (
    <div className="card space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-medium break-words">{tool.name}</h2>
          <p className="text-sm text-muted">
            {categoryLabels[tool.category]} · {conditionLabels[tool.condition]}
          </p>
        </div>
        <AvailabilityBadge value={tool.availability} />
      </div>
      <p className="text-sm break-words">{tool.description}</p>
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-2">
        <button
          className="button button-quiet"
          onClick={() => setEditing(true)}
        >
          Edit
        </button>
        <ConfirmButton
          label="Delete"
          confirmLabel="Delete it"
          disabled={busy}
          onConfirm={() => void run(() => remove({ toolId: tool._id }))}
        />
      </div>
    </div>
  );
}
