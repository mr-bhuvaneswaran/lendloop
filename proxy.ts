import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isAppPage = createRouteMatcher(["/app(.*)"]);

// A convenience redirect only. The data itself is guarded in Convex.
export default clerkMiddleware(async (auth, request) => {
  if (isAppPage(request)) await auth.protect();
});

export const config = {
  matcher: ["/((?!_next|[^?]*\\.(?:css|js|svg|png|ico|webp|woff2?)).*)"],
};
