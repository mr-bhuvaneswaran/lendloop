"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import {
  Authenticated,
  AuthLoading,
  useMutation,
  useQuery,
} from "convex/react";
import { api } from "@/convex/_generated/api";
import { ErrorText, Loading } from "./ui";
import { useAction } from "@/lib/useAction";

const links = [
  { href: "/app", label: "All tools" },
  { href: "/app/listings", label: "My listings" },
  { href: "/app/requests", label: "My requests" },
  { href: "/app/incoming", label: "Incoming requests" },
];

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <AuthLoading>
        <Loading />
      </AuthLoading>
      <Authenticated>
        <SignedIn>{children}</SignedIn>
      </Authenticated>
    </>
  );
}

function SignedIn({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const me = useQuery(api.users.me);
  const ensure = useMutation(api.users.ensure);
  const { error, run } = useAction();

  // Creates the person's row on their first visit and refreshes it after.
  useEffect(() => {
    void run(() => ensure());
    // `run` is new on every render, and one call per visit is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ensure]);

  if (error) {
    return (
      <div className="p-8 text-center">
        <ErrorText>{error}</ErrorText>
      </div>
    );
  }
  if (!me) return <Loading />;

  const all =
    me.role === "admin"
      ? [...links, { href: "/app/admin", label: "Admin" }]
      : links;
  return (
    <>
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link href="/" className="text-lg font-semibold">
            LendLoop
          </Link>
          <UserButton />
        </div>
        <nav
          aria-label="Main"
          className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-2"
        >
          {all.map(({ href, label }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`border-b-2 px-3 py-2.5 text-sm whitespace-nowrap ${
                  active
                    ? "border-leaf font-medium"
                    : "border-transparent text-muted hover:text-ink"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
    </>
  );
}
