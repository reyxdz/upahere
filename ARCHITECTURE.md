# UpaHere architecture

The structure and rules every contributor follows. **Must** and **never** are strict. To change one, write a decision record in `docs/decisions/` and get the owner's approval first.

Status: approved December 30, 2026.

## 1. The shape

UpaHere is a **modular monolith**: one Next.js app, one database, and one shared package. Features are separate folders inside the app, not separate services.

```text
PWA screens ───────┐
Tenant link page ──┼──> /api/v1 ──> service ──> repository ──> Postgres
Native app (later) ┘       │           │
                           │           └──> packages/core (billing rules)
                           └──> checks who is asking, and validates the input
```

Each layer has one job:

| Layer | Does | Never does |
|---|---|---|
| **Screen** | Shows data, collects input, calls the API | Calculates money, talks to the database |
| **Route** | Checks identity, validates input, calls one service, returns the result | Contains business rules or queries |
| **Service** | Checks permission, applies the rules, runs the transaction, writes the audit entry | Knows about HTTP, cookies or React |
| **Repository** | Reads and writes the database, always limited to one organization | Decides what is allowed |
| **Core** | Calculates bills, splits, due dates and balances | Touches the network, database, clock or environment |

**Why:** the native app can reuse everything below the screens, and money rules can be tested without a browser or a database.

## 2. Folders

```text
upahere/
├── apps/
│   ├── web/                          the PWA and the API
│   │   ├── public/                   icons and other static files
│   │   ├── e2e/                      Playwright tests of whole flows
│   │   └── src/
│   │       ├── app/                  routes only, kept thin
│   │       │   ├── (marketing)/      public home page, pricing, privacy
│   │       │   ├── (auth)/           sign in, sign up, reset
│   │       │   ├── (landlord)/       home, properties, tenants, bills, payments
│   │       │   ├── (caretaker)/      today, payments, meters
│   │       │   ├── t/[token]/        tenant page, opened by private link
│   │       │   ├── api/
│   │       │   │   ├── v1/           public API, used by the PWA and later the native app
│   │       │   │   └── internal/     scheduled jobs only, protected by a secret
│   │       │   ├── manifest.ts       PWA manifest
│   │       │   ├── sw.ts             service worker
│   │       │   ├── globals.css       Tailwind and global styles
│   │       │   └── layout.tsx
│   │       ├── features/             one folder per feature: its screens and hooks
│   │       │   ├── properties/
│   │       │   ├── tenants/
│   │       │   ├── billing/
│   │       │   ├── payments/
│   │       │   ├── meters/
│   │       │   └── tenant-page/
│   │       ├── components/ui/        shared buttons, inputs, dialogs (no feature logic)
│   │       ├── lib/                  API client and small browser helpers
│   │       ├── server/               server-only; never imported by a client component
│   │       │   ├── auth/             who is asking, and what they may do
│   │       │   ├── db/               Drizzle client, schema, migrations
│   │       │   ├── modules/          one folder per feature
│   │       │   │   └── billing/
│   │       │   │       ├── billing.service.ts
│   │       │   │       ├── billing.repository.ts
│   │       │   │       └── billing.service.test.ts
│   │       │   ├── storage/          signed upload and view links
│   │       │   ├── http/             error format, request wrapper, rate limits
│   │       │   └── env.ts            validates environment variables at startup
│   │       └── proxy.ts              session refresh and simple redirects only
│   └── mobile/                       Expo app. Do not create until the PWA has proven itself
├── packages/
│   └── core/                         plain TypeScript, no framework
│       └── src/
│           ├── money/                centavos, rounding, splitting
│           ├── billing/              periods, due dates, bill lines, balances
│           ├── contracts/            Zod schemas for every API request and response
│           ├── permissions/          the role table in section 6
│           └── brand/                color, type and spacing values
├── docs/
│   ├── decisions/                    numbered decision records
│   ├── constraints.md                facts about users and the law that shape the design
│   └── runbooks/                     deploy, restore a backup, handle a data incident
├── .github/                          CI workflows, code owners and pull request template
├── .githooks/                        local checks before a commit
├── ARCHITECTURE.md                   this file
├── .env.example                      every variable name, with no real values
├── biome.json
├── package.json
├── pnpm-lock.yaml
└── pnpm-workspace.yaml
```

### Folder rules

1. **Code lives with its feature.** A file moves to a shared folder only when a second feature really uses it.
2. **Files in `app/` stay thin.** They load data and render a component from `features/`.
3. **A feature never imports another feature's internal files.** On the server, it calls the other feature's service.
4. **Never create a folder called `utils`, `helpers`, `common` or `misc`.** Name it after what it does.
5. **Unit tests sit beside the file they test.** Only whole-flow tests go in `e2e/`.
6. **Names:** files and folders in `kebab-case`, components in `PascalCase`, functions in `camelCase`, database tables and columns in `snake_case`.

### What may import what

| From | May import |
|---|---|
| `packages/core` | Nothing except Zod |
| `components/ui` | `core/brand` |
| `features/*` | `components/ui`, `lib`, `core` |
| `app/api/*` | `server/*`, `core` |
| `app/*` pages | `features/*` and `core/brand`, plus `server/modules/*/*.service` for reading only |
| `server/modules/*` | `server/*`, `core` |

## 3. Data model

| Table | Holds |
|---|---|
| `organizations` | One landlord's account. **Every table below also carries `organization_id`** |
| `memberships` | Which user has which role in which organization |
| `property_access` | Which properties a caretaker may work on |
| `properties` | A building or address |
| `spaces` | A whole unit, a room or a bed. A bed's `parent_id` is its room; a room's is its unit |
| `tenants` | Name and contact number |
| `tenancies` | One tenant in one space, with dates, rent, due day and deposit |
| `meters`, `meter_readings` | Electricity and water meters and their readings |
| `utility_bills` | The total from the provider, and how it is split |
| `bills`, `bill_lines` | What one tenancy owes for one period, line by line |
| `payments`, `payment_proofs` | Money received or claimed, and the screenshot |
| `tenant_links` | Hashed private links, with expiry and cancelled dates |
| `audit_events` | Who did what, and when |

### Data rules

1. **Beds, rooms and whole units share one `spaces` table.** This is what lets one system cover a bedspace and a house.
2. **A space cannot have two overlapping tenancies.** The database must enforce it with an exclusion constraint.
3. **A room and its beds cannot be rented at the same time.** The service must check this inside a transaction that locks the parent space.
4. **One active rent bill per tenancy per period.** The database must enforce it with a unique index that ignores cancelled bills, so a cancelled bill can be replaced.
5. **Links between tables must include `organization_id`,** so a record can never point into another landlord's data.
6. **Ids are random UUIDs.** Never show a countable number in a URL.

## 4. Money and dates

These are the rules most likely to lose a landlord's trust if broken.

1. **Store money as whole centavos in an integer.** Never use decimals or floating point. Names end in `_centavos`.
2. **Split bills so the parts add up exactly to the total.** Leftover centavos go to the largest remainders, with ties in a fixed order.
3. **Never store a balance.** Calculate it from bills and approved payments.
4. **Never edit or delete a sent bill or an approved payment.** Cancel it with a reason and create a new one. The only exception is erasing personal data under section 6.
5. **A tenant's upload is a claim, not a payment.** It counts only after the landlord, or a caretaker recording cash, confirms it.
6. **UpaHere never holds or moves rent money.**
7. **Save moments in UTC. Save due dates as plain dates.** Work out "today" in `Asia/Manila`.
8. **If the due day does not exist in a month, use the last day of that month.** Due day 31 becomes February 28 or 29.
9. **Keep the rent, rate and split used on each bill.** A later change must never alter an old bill.
10. **Legal limits, such as rent caps, are dated settings.** Never write them into the code.
11. **Call them "payment records", never "official receipts".**

## 5. API rules

1. **Every change goes through `/api/v1`.** No Server Actions, because the native app cannot use them.
2. **Pages may read through a service directly.** They may never write that way.
3. **Every request and response has a Zod schema in `core/contracts`.** Unknown fields are rejected.
4. **Never return a database row as is.** Return only the fields the screen needs.
5. **Every error has the same shape:** `{ "error": { "code": "BILL_ALREADY_SENT", "message": "…" } }`. The message is plain language a landlord understands.
6. **Creating a payment or bill requires an `Idempotency-Key`,** so a double tap or a weak signal never records it twice.
7. **Lists are always paged.**
8. **Never break v1.** Add optional fields freely; removing or renaming one needs `/api/v2`, because old native apps stay installed for years.
9. **Return 404, not 403, for another organization's record,** so nobody can test whether it exists.

## 6. Security and privacy

### Who may do what

| Action | Landlord | Caretaker | Tenant link |
|---|---|---|---|
| Manage properties, spaces and tenants | Yes | No | No |
| See bills | All | Assigned properties | Own only |
| Create, send or cancel bills | Yes | No | No |
| Enter meter readings | Yes | Assigned properties | No |
| Record cash received | Yes | Assigned properties | No |
| Approve uploaded proof | Yes | No | No |
| Upload proof | No | No | Own only |
| Invite people, export or delete data | Yes | No | No |

### Access rules

1. **Every service call starts with a permission check.** Hiding a button is not security.
2. **Every repository function takes `organizationId` first and filters by it.** There are no exceptions.
3. **Verify users on the server with `getClaims()`.** Never trust `getSession()` there. Look up the role in `memberships` on every request.
4. **`proxy.ts` is never the only check.**
5. **Row-level security is on for every table, with no public policies.** The browser never queries the database. This blocks Supabase's public API, but **not** mistakes in our own server code, because the server's connection may bypass it. Rules 1 and 2, and the isolation tests in section 9, cover that.
6. **Use Supabase's publishable and secret keys,** not the older `anon` and `service_role` keys, which are being retired. The secret key bypasses row-level security, so it stays on the server.
7. **Everything in `server/` imports `server-only`,** so the build fails if it reaches the browser.

### Tenant links

1. At least 128 bits of randomness. Store only the hash.
2. The landlord can cancel or replace a link at any time. It expires once the tenant has moved out and the last bill is settled.
3. The page is hidden from search engines, sends no referrer, and is rate limited.
4. It shows only that tenant's bills, with no contact details of other people except the landlord's payment instructions.

### Files

1. Storage is private. Uploads and views use short-lived signed links.
2. Accept JPEG, PNG and WebP only, up to 5 MB. Check the content, not just the file name.
3. Remove location data from photos. Use random file names.

### Personal data

1. **Collect only what billing needs.** No government IDs in the MVP.
2. **Never log** names, phone numbers, links, tokens, proof images or request bodies. Sentry must remove them too.
3. Landlords can export and delete their data. Write down how long each kind is kept.
4. **Before launch, have a lawyer review the privacy notice and duties under the Data Privacy Act.** This file is not legal advice.

## 7. PWA rules

1. **Works on a 360 px wide, inexpensive Android phone first.**
2. **Offline is for viewing only.** Show the last data loaded, with "Last updated" and the time.
3. **Never cache** tenant pages, signed links, sign-in pages or anything that is not a GET request.
4. **Clear cached data on sign-out.**
5. **Never lose what someone typed** when the signal drops. Keep the form and offer to try again.
6. **Tell people when a new version is ready.** Never reload in the middle of a form.
7. **Targets for the tenant page:** main content within 2.5 seconds on a mid-range phone over 4G, and under 100 KB of compressed JavaScript.

## 8. Design rules

1. **Two main colors and one accent:** Capiz `#F1F3F2`, Narra `#35201C`, Ilaw `#EDA41A`. Shades of the main two are fine.
2. **Ilaw is only for what to press or what needs attention.** Never use it for text. Words on it are Narra.
3. **Green `#2F6B4A` only for confirmed payments. Red `#B3261E` only for deleting or what cannot be undone.**
4. **Color never carries meaning alone.** Always add a word or label.
5. **Take values from `core/brand`.** Never write a hex code in a component.
6. **One main action per screen.** Text is at least 16 px, and touch targets at least 44 px.
7. **Peso amounts use Familjen Grotesk.** Everything else people read uses Hanken Grotesk.
8. **Plain words.** "2 tenants haven't paid yet", not "2 accounts receivable outstanding".
9. **Every screen has loading, empty, error and offline states.**

## 9. Testing

| Kind | Covers | Tool |
|---|---|---|
| Unit | Everything in `packages/core` | Vitest |
| Integration | Services and repositories against a real Postgres | Vitest, in CI |
| Whole flow | Set up and bill, pay and approve, caretaker reading | Playwright, in CI |

**A change cannot merge without tests for these, when it touches them:**

- Split parts always add up to the total
- Running monthly billing twice creates one bill
- Due dates in February, on the 31st and across the new year
- **One landlord can never read or change another's records**
- A caretaker cannot act outside assigned properties
- A cancelled or expired tenant link stops working
- The same payment sent twice is recorded once

Every fixed bug gets a test that fails without the fix.

## 10. Database changes and jobs

1. **Change the schema only through committed Drizzle migrations.** Never by hand in the dashboard.
2. **Never edit a migration that has run anywhere shared.** Add a new one.
3. **Change in three releases:** add the new column, move the code and data, then remove the old column.
4. **The monthly billing job calls `/api/internal`,** which uses the same service as the app. The rules must never be rewritten in SQL.
5. **Every job must be safe to run twice,** work in small batches, and continue after a failure.
6. **A failed job must alert the owner.**
7. **Practice restoring a backup before the first real landlord,** then every three months.

## 11. Environments and delivery

| Environment | Data | Used for |
|---|---|---|
| Local | Made-up | Building |
| Staging | Made-up | Testing pull requests |
| Production | Real | Landlords |

1. **Staging and production are separate Supabase projects.** Never copy real tenant data out of production.
2. **Secrets live in the hosting settings,** never in the repository, a chat or a screenshot. The app refuses to start if one is missing.
3. **One branch and one pull request per change,** started fresh from `main` and merged by squash only.
4. **CI must pass:** formatting, lint, types, tests, migration check and build.
5. **Only the owner approves, merges and releases.**
6. **Never force-push or rewrite pushed history.**
7. **Real people only.** Every commit is authored, committed and co-authored by a real person on the contributor list. Never credit a tool in commits, pull requests or code comments. GitHub may appear as the committer when the owner squash merges or presses "Update branch" on the website.
8. **Every release can be undone.** Because of section 10, rule 3, the previous version still works with the new database.

## 12. Code rules

1. **TypeScript strict mode.** No `any`, no `@ts-ignore`. Validate anything from outside with Zod instead of casting it.
2. **Server Components by default.** Add `"use client"` only where a person interacts.
3. **Bills and payments are always loaded fresh.** Never put them in a shared cache.
4. **Pass the current time into `core` functions.** They never read the clock.
5. **Handle an error or let it rise.** Never swallow one silently.
6. **Comments explain why,** not what.
7. **A new dependency needs a reason in the pull request.** Prefer what is already installed.

## 13. What enforces each rule

A rule nobody checks will be broken. Set these up **before the first feature**.

| Rule | Enforced by |
|---|---|
| Imports go the right way | Biome import restrictions, plus package `exports` |
| Server code stays off the browser | `server-only`, which fails the build |
| No `any`, consistent style | TypeScript strict and Biome |
| One bill per period, no overlapping tenancies | Database constraints |
| Organizations stay separate | Isolation tests for every repository |
| Row-level security is on everywhere | A CI test that lists tables without it |
| Secrets stay out | Git hook, CI scan and `env.ts` |
| No force-push, CI required | GitHub branch rules |
| Only real people on commits | Git hook and CI, which allow only a list of known contributors |

## 14. Not yet

Do not add these until the need is real, and write a decision record first:

- The native app, public marketplace, inventory and repairs
- Online checkout or handling rent money
- Microservices, message queues, Redis or GraphQL
- A second shared package
- Offline editing

## 15. Versions

Checked on December 30, 2026. Pin exact versions. Versions marked * were installed and built together in a trial run; the rest are the latest found and still need a trial.

| Tool | Version | Tool | Version |
|---|---|---|---|
| Node.js | 24 LTS * | Drizzle ORM | 0.45.4 |
| pnpm | 12.21.0 * | Zod | 4.6.7 |
| Next.js | 16.5.3 * | supabase-js | 2.121.0 |
| React | 19.3.1 * | @supabase/ssr | 0.12.7 |
| TypeScript | 5.9.3 * | @serwist/next | 9.6.0 |
| Tailwind CSS | 4.3.3 * | Vitest | 5.1.2 |
| Biome | 2.4.2 | Playwright | 1.66.1 |
| Expo (later) | 58.1.5 | Sentry for Next.js | 11.30.0 |

**Check during setup:**

- Stay on TypeScript 5, which the Next.js 16.5.3 generator installs. Move to 7 only when Next.js, Drizzle and Serwist all support it.
- Serwist works with Turbopack, which Next.js uses to build.
- The connection mode Supabase recommends for serverless hosting, and the Drizzle settings it needs.
- Drizzle is still below 1.0, so read its release notes before every upgrade.

## 16. Build order

1. Repository, CI, git hooks and the checks in section 13
2. `core`: money, splitting, periods and due dates, with tests
3. Database schema, permissions and isolation tests
4. Properties, spaces and tenants
5. Bills, then the monthly job
6. Tenant page and payment proof
7. Caretaker access and meter readings
8. Installing, offline viewing, error tracking and a restore test
9. First real landlord

## 17. Decisions still open

| Question | Recommendation |
|---|---|
| Landlord sign-in: email, Google or mobile number? | Email and Google first. SMS codes cost money for each message |
| How long to keep records after a tenant leaves? | Ask the lawyer, then write it here |
