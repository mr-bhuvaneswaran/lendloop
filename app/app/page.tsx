"use client";

import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { AvailabilityBadge } from "@/components/AvailabilityBadge";
import { RequestForm } from "@/components/RequestForm";
import { Badge, Empty, Loading, PageTitle } from "@/components/ui";
import { categoryLabels, conditionLabels } from "@/lib/labels";
import { useToday } from "@/lib/useNow";

type Category = Doc<"tools">["category"];

export default function AllToolsPage() {
  const today = useToday();
  const [category, setCategory] = useState<Category | "all">("all");
  const tools = useQuery(api.tools.list, {
    today,
    ...(category === "all" ? {} : { category }),
  });

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <PageTitle>All tools</PageTitle>
        <label className="flex items-center gap-2 text-sm text-muted">
          Category
          <select
            className="field w-auto text-ink"
            value={category}
            onChange={(e) => setCategory(e.target.value as Category | "all")}
          >
            <option value="all">All</option>
            {Object.entries(categoryLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {tools === undefined ? (
        <Loading />
      ) : tools.length === 0 ? (
        <Empty>Nothing here yet.</Empty>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {tools.map((tool) => (
            <li key={tool._id} className="card flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-medium break-words">{tool.name}</h2>
                  <p className="text-sm text-muted">
                    {categoryLabels[tool.category]} ·{" "}
                    {conditionLabels[tool.condition]}
                  </p>
                </div>
                <AvailabilityBadge value={tool.availability} />
              </div>
              <p className="text-sm break-words">{tool.description}</p>
              <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
                {tool.isMine ? "Your listing" : `From ${tool.ownerName}`}
                {tool.trustedLender && (
                  <Badge tone="good">Trusted Lender</Badge>
                )}
              </p>
              {!tool.isMine && (
                <div className="mt-auto">
                  <RequestForm toolId={tool._id} today={today} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
