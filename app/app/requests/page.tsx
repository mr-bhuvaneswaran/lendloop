"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { ConfirmButton } from "@/components/ConfirmButton";
import { LoanCard, type Loan } from "@/components/LoanCard";
import { Empty, ErrorText, Loading, PageTitle } from "@/components/ui";
import { useAction } from "@/lib/useAction";

export default function MyRequestsPage() {
  const loans = useQuery(api.loans.listMyRequests);
  return (
    <>
      <PageTitle>My requests</PageTitle>
      {loans === undefined ? (
        <Loading />
      ) : loans.length === 0 ? (
        <Empty>You haven&apos;t asked to borrow anything yet.</Empty>
      ) : (
        <ul className="space-y-3">
          {loans.map((loan) => (
            <li key={loan._id}>
              <MyRequest loan={loan} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function MyRequest({ loan }: { loan: Loan }) {
  const cancel = useMutation(api.loans.cancel);
  const { busy, error, run } = useAction();
  return (
    <LoanCard loan={loan} people={`From ${loan.otherPerson}`}>
      {loan.status === "pending" && (
        <ConfirmButton
          label="Cancel request"
          confirmLabel="Cancel it"
          disabled={busy}
          onConfirm={() => void run(() => cancel({ loanId: loan._id }))}
        />
      )}
      <ErrorText>{error}</ErrorText>
    </LoanCard>
  );
}
