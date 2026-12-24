"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { LoanCard, type Loan } from "@/components/LoanCard";
import { Empty, ErrorText, Loading, PageTitle } from "@/components/ui";
import { useAction } from "@/lib/useAction";

export default function IncomingPage() {
  const loans = useQuery(api.loans.listIncoming);
  return (
    <>
      <PageTitle>Incoming requests</PageTitle>
      {loans === undefined ? (
        <Loading />
      ) : loans.length === 0 ? (
        <Empty>No one has asked for your tools yet.</Empty>
      ) : (
        <ul className="space-y-3">
          {loans.map((loan) => (
            <li key={loan._id}>
              <IncomingRequest loan={loan} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function IncomingRequest({ loan }: { loan: Loan }) {
  const approve = useMutation(api.loans.approve);
  const decline = useMutation(api.loans.decline);
  const markReturned = useMutation(api.loans.markReturned);
  const { busy, error, run } = useAction();
  const loanId = loan._id;

  return (
    <LoanCard loan={loan} people={`For ${loan.otherPerson}`}>
      {loan.status === "pending" && (
        <div className="flex gap-2">
          <button
            className="button button-main"
            disabled={busy}
            onClick={() => void run(() => approve({ loanId }))}
          >
            Approve
          </button>
          <button
            className="button button-quiet"
            disabled={busy}
            onClick={() => void run(() => decline({ loanId }))}
          >
            Decline
          </button>
        </div>
      )}
      {loan.status === "approved" && (
        <button
          className="button button-quiet"
          disabled={busy}
          onClick={() => void run(() => markReturned({ loanId }))}
        >
          Mark as returned
        </button>
      )}
      <ErrorText>{error}</ErrorText>
    </LoanCard>
  );
}
