"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { ConfirmButton } from "@/components/ConfirmButton";
import { LoanCard } from "@/components/LoanCard";
import { Badge, Empty, ErrorText, Loading, PageTitle } from "@/components/ui";
import { categoryLabels, timeAgo } from "@/lib/labels";
import { useAction } from "@/lib/useAction";
import { useNow, useToday } from "@/lib/useNow";

export default function AdminPage() {
  const me = useQuery(api.users.me);
  if (!me) return <Loading />;
  if (me.role !== "admin") return <Empty>This page is for admins.</Empty>;
  return (
    <div className="space-y-10">
      <PageTitle>Admin</PageTitle>
      <Failures />
      <Lenders />
      <Listings />
      <Loans />
    </div>
  );
}

function Failures() {
  const failures = useQuery(api.automation.listFailuresForAdmin);
  const now = useNow();
  if (!failures?.length) return null;
  return (
    <section>
      <h2 className="mb-3 font-semibold">Failed automation runs</h2>
      <ul className="card space-y-2 text-sm">
        {failures.map((failure) => (
          <li key={failure._id} className="break-words">
            {failure.workflow}, at “{failure.node}”: {failure.message}{" "}
            <span className="text-muted">
              (run {failure.executionId}, {timeAgo(failure._creationTime, now)})
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Lenders() {
  const users = useQuery(api.users.listForAdmin);
  const setTrusted = useMutation(api.users.setTrustedLender);
  const { busy, error, run } = useAction();
  return (
    <section>
      <h2 className="mb-3 font-semibold">Neighbors</h2>
      <ErrorText>{error}</ErrorText>
      {users === undefined ? (
        <Loading />
      ) : (
        <ul className="card divide-y divide-line py-0">
          {users.map((user) => (
            <li
              key={user._id}
              className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
            >
              <span className="flex items-center gap-2">
                {user.name}
                {user.trustedLender && (
                  <Badge tone="good">Trusted Lender</Badge>
                )}
              </span>
              <button
                className="button button-quiet"
                disabled={busy}
                onClick={() =>
                  void run(() =>
                    setTrusted({
                      userId: user._id,
                      trusted: !user.trustedLender,
                    }),
                  )
                }
              >
                {user.trustedLender ? "Remove trust" : "Mark as trusted"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Listings() {
  const tools = useQuery(api.tools.list, { today: useToday() });
  const remove = useMutation(api.tools.removeAsAdmin);
  const { busy, error, run } = useAction();
  return (
    <section>
      <h2 className="mb-3 font-semibold">Listings</h2>
      <ErrorText>{error}</ErrorText>
      {tools === undefined ? (
        <Loading />
      ) : tools.length === 0 ? (
        <Empty>No listings.</Empty>
      ) : (
        <ul className="card divide-y divide-line py-0">
          {tools.map((tool) => (
            <li
              key={tool._id}
              className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
            >
              <span className="min-w-0 break-words">
                {tool.name}{" "}
                <span className="text-muted">
                  {categoryLabels[tool.category]}, from {tool.ownerName}
                </span>
              </span>
              <ConfirmButton
                label="Remove"
                confirmLabel="Remove it"
                disabled={busy}
                onConfirm={() => void run(() => remove({ toolId: tool._id }))}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Loans() {
  const loans = useQuery(api.loans.listAllForAdmin);
  return (
    <section>
      <h2 className="mb-3 font-semibold">All loans</h2>
      {loans === undefined ? (
        <Loading />
      ) : loans.length === 0 ? (
        <Empty>No loans yet.</Empty>
      ) : (
        <ul className="space-y-3">
          {loans.map((loan) => (
            <li key={loan._id}>
              <LoanCard
                loan={loan}
                people={`${loan.ownerName} to ${loan.otherPerson}`}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
