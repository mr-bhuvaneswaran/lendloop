# LendLoop

Borrow what you need. Lend what you don't.

A side project: neighbors list tools, ask to borrow them for a few days, and get a message when something changes. Next.js (App Router) for the screens, Clerk for sign-in, Convex for data and rules, n8n for messages and overdue reminders, TypeScript throughout.

## Features

- **Public page:** names and categories of available tools, read only.
- **Members:** list, edit and delete tools; ask to borrow for a date range; approve, decline, mark as returned.
- **Admins:** see every loan, remove any listing, mark a Trusted Lender, see failed automation runs.
- **Automation:** a message on every loan change, one reminder a day per overdue loan, and a line on each loan such as "Reminder sent 2 days ago".

Messages are mocked: n8n writes them to its log with the address masked. Replace the "Send (mock log)" node in both workflows with an email node to send real ones.

## Run it locally

You need Node 22 or newer, Docker, and a free Clerk account.

1. **Install:** `npm install`
2. **Clerk:** create an application and turn on its Convex integration, which adds the token Convex checks. Make sure the token includes `email` and `name`.
3. **Convex:** run `npx convex dev` and leave it running. Choose to run it on your machine, or sign in to use a cloud deployment. It writes `.env.local` and regenerates `convex/_generated`.
4. **App keys:** add the two Clerk keys from `.env.example` to `.env.local`.
5. **Secrets:** make two different ones with `openssl rand -hex 32`, then set the Convex variables below with `npx convex env set NAME value`.
6. **n8n:** copy `n8n/.env.example` to `n8n/.env`, fill it in, then run `docker compose up` inside `n8n/`. The first start imports and publishes the workflows. n8n is at http://localhost:5678.
7. **App:** `npm run dev`, then open http://localhost:3000.
8. **First admin:** sign in once, copy your id from the `users` table in the Convex dashboard, and run `npx convex run users:setRole '{"userId":"<id>","role":"admin"}'`.

A cloud Convex deployment can't reach `localhost`. With one, host n8n somewhere public or open a tunnel to it, and use that address in `N8N_WEBHOOK_URL`.

### Environment variables

| Where                 | Name                                | What it is                                                          |
| --------------------- | ----------------------------------- | ------------------------------------------------------------------- |
| `.env.local`          | `NEXT_PUBLIC_CONVEX_URL`            | Convex address, written by `convex dev`                             |
| `.env.local`          | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk public key                                                    |
| `.env.local`          | `CLERK_SECRET_KEY`                  | Clerk secret key, server only                                       |
| Convex                | `CLERK_JWT_ISSUER_DOMAIN`           | Clerk Frontend API URL                                              |
| Convex                | `N8N_WEBHOOK_URL`                   | `http://localhost:5678/webhook/lendloop-request`, or the public one |
| Convex and `n8n/.env` | `N8N_WEBHOOK_SECRET`                | Signs calls from Convex to n8n                                      |
| Convex and `n8n/.env` | `CONVEX_HTTP_SECRET`                | Signs calls from n8n to Convex                                      |
| `n8n/.env`            | `CONVEX_SITE_URL`                   | Convex HTTP actions address                                         |
| `n8n/.env`            | `N8N_ENCRYPTION_KEY`                | Encrypts credentials inside n8n                                     |

## How it fits together

```
Browser ── Clerk sign-in ──> Next.js
   │
   └── queries and mutations, with the Clerk token ──> Convex
                                                         │  ▲
                            signed webhook, on a change  │  │  signed calls: overdue,
                                                         ▼  │  claim, report, failure
                                                        n8n ──> message (mock log)
```

- `convex/` holds every rule. The screens only hide buttons; they never decide access.
- A loan change writes an `automationEvents` row in the same transaction and schedules the call to n8n. If the change rolls back, no message goes out.
- `n8n/workflows/` has the exported JSON: request notification, overdue reminders, an error handler, and the signing step the others share.

### Reliability

- **Sent once:** every message has a key, such as one per loan per day for reminders. A workflow claims the key before it sends. A second run finds it claimed or done and stops.
- **Retries:** Convex tries n8n again after about 15 seconds, 1 minute, 5 minutes and 20 minutes. n8n retries its calls to Convex.
- **Missed runs:** reminders run at 09:00 UTC and again at 10:00, which only picks up what the first run missed.
- **Failures:** the error workflow reports to Convex, and admins see it on their page.
- **The gap that remains:** if n8n stops after sending and before reporting, the claim runs out and the message can go twice. A rare duplicate is better here than a lost message.

## Security and data decisions

- **Access** is checked inside each Convex function from the verified Clerk token. Roles live in the database, start as `user`, and change only through an internal function that browsers can't call.
- **Public data** is limited to a tool's name and category. The public query never reads or returns the owner.
- **Emails** stay on the server. No query returns one, not even to admins. Only the notification code reads them.
- **n8n gets the minimum:** recipient name and email, tool name and dates. It isn't told who the other person is.
- **Both directions are signed** with HMAC-SHA256 over the time, method, path and body, using a separate secret each way. Calls older than five minutes are refused.
- **Secrets** live in environment variables and n8n's encrypted credentials. The workflow JSON has none, and workflows can't read environment variables.
- **Little is kept:** n8n saves no successful runs and drops failed ones after three days. Convex logs a failure without its contents.

## Checks

```
npm run typecheck
npm run lint
npm test
npm run build
```

`npm test` runs the Convex functions in memory: who can do what, date clashes, signatures, retries and duplicates.

### Testing the workflows

`tests/n8n.live.test.ts` runs the same functions against a real n8n and is skipped by default. It uses its own test secrets, so give it a separate n8n:

1. Set `N8N_WEBHOOK_SECRET` and `CONVEX_HTTP_SECRET` in `n8n/.env` to the two values in `tests/helpers.ts`, and `CONVEX_SITE_URL` to `http://host.docker.internal:3211`.
2. In that n8n, set the overdue workflow to run every few seconds.
3. Run `N8N_LIVE_URL=http://127.0.0.1:5678 npm test`.

### Tested so far

**Passing:** the in-memory tests, the production build, and the live test against n8n 2.50.19 installed from npm.

**Not tested yet:**

- signing in with a real Clerk application
- the app against a running Convex backend
- starting n8n from the Docker Compose file

## Before production

- Send real messages through an email provider, with an unsubscribe choice and bounce handling.
- Replace the pinned n8n 2.x image with a supported version, on Postgres, behind HTTPS and its own sign-in.
- Add rate limits on requests and listings, and paging: lists stop at a fixed size today.
- Delete a person's data when they delete their Clerk account, through a Clerk webhook.
- Set a retention period for old loans and events.
- Use each neighborhood's own time zone. Days are UTC now.
- Add alerts on failed runs, a content security policy, and browser tests for the main path.
- Rotate both signing secrets on a schedule, accepting the old and new one for a short time.

## How AI was used

AI (Claude) wrote most of this code, the tests and this README.
