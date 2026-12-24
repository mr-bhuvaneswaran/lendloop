import type { AuthConfig } from "convex/server";

export default {
  providers: [
    {
      // The Clerk "Frontend API URL", set with `npx convex env set`.
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN!,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
