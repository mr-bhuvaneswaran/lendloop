"use client";

import Link from "next/link";
import { SignInButton } from "@clerk/nextjs";
import {
  AuthLoading,
  Authenticated,
  Unauthenticated,
  useQuery,
} from "convex/react";
import { api } from "@/convex/_generated/api";
import { Empty, Loading } from "@/components/ui";
import { categoryLabels } from "@/lib/labels";

export default function HomePage() {
  const tools = useQuery(api.tools.listPublic);

  return (
    <main className="mx-auto max-w-5xl px-4 pb-16">
      <section className="py-16 text-center">
        <h1 className="text-4xl font-semibold tracking-tight">LendLoop</h1>
        <p className="mt-3 text-lg text-muted">
          Borrow what you need. Lend what you don&apos;t.
        </p>
        <div className="mt-8 flex min-h-10 justify-center">
          <AuthLoading>
            <span className="text-sm text-muted">Checking your sign-in…</span>
          </AuthLoading>
          <Unauthenticated>
            <SignInButton mode="modal" forceRedirectUrl="/app">
              <button className="button button-main">
                Sign in to lend or borrow
              </button>
            </SignInButton>
          </Unauthenticated>
          <Authenticated>
            <Link className="button button-main" href="/app">
              Open LendLoop
            </Link>
          </Authenticated>
        </div>
      </section>

      <h2 className="mb-4 text-lg font-semibold">Available nearby</h2>
      {tools === undefined ? (
        <Loading />
      ) : tools.length === 0 ? (
        <Empty>No tools are free right now. Yours could be the first.</Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => (
            <li key={tool._id} className="card">
              <p className="font-medium break-words">{tool.name}</p>
              <p className="text-sm text-muted">
                {categoryLabels[tool.category]}
              </p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
