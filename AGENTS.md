# AGENTS.md

Guidance for coding agents working in this repository. See `README.md` for the features, setup and
the security model.

## What this is

Binderly, a Next.js 15 app (Pages Router, API routes, React 18, TypeScript, Redux Toolkit, Tailwind)
to track the value of a Pokémon TCG collection. Users sign in with Google (NextAuth v4, JWT
sessions) and keep binders and wishlists in MongoDB. The catalog and prices are written by the
scraper in the sibling repository `../collection-manager-backend`: this app only reads them.

## Commands

```bash
yarn install
yarn typecheck       # tsc --noEmit (must pass)
yarn lint            # ESLint: hooks dependencies, Next.js, TypeScript (must pass)
yarn test            # vitest (unit + db) and node:test (offline)
yarn test:unit       # pure logic only, no MongoDB
yarn test:coverage   # vitest with a coverage report in coverage/
yarn test:e2e        # Playwright journeys on a production build in .next-e2e
yarn build           # production build
```

- The user keeps `yarn dev` running on port 5555. Do not start a second dev server or `next build`
  while it runs: both write `.next/` and break the running one. Ask before building.
  `yarn test:e2e` is safe alongside it: it builds into `.next-e2e` and serves on port 5556.
- `yarn db:setup --apply`, `yarn demo:generate` and the `scripts/*.mjs` with `--apply` write to the
  database in `.env` (production). Only run their dry runs unless asked.
- Database tests (`tests/db/`) use a throwaway `mongodb-memory-server` replica set with the
  production rules from `scripts/collection-rules.mjs`. After changing `lib/db/`, an API route or
  the rules, run `yarn test`. Routes are called through `tests/db/call.ts` (`call`, plus `visitor`
  and `inOneWindow` for rate limits); only `getUserId` is mocked.
- `tests/db/demo-parity.test.ts` runs the same scenarios through the API routes and through
  `lib/demo-collection.ts` and compares the collections and answers. A rule changed on one side
  (limits, set binders, linked lists, moves) must change on the other, with a scenario here.
- `tests/contract.test.ts` type-checks the backend's document types against `types/mongodb.ts`
  (needs `../collection-manager-backend` or `BACKEND_DIR`; skipped locally without it, required in CI, where
  `REQUIRE_CONTRACT` fails the run without the `BACKEND_TOKEN` secret). When it fails, the scraper's format
  changed: update the frontend types and their readers.
- End-to-end (`e2e/`): `e2e/server.mjs` starts a throwaway MongoDB seeded from `e2e/catalog.mjs`
  and `next start`; `signIn` in `e2e/session.ts` mints a NextAuth session cookie with the test
  secret, no Google, after creating the user's `users` document (sessions without one are refused). Every journey runs on a desktop and a phone layout: find buttons by role and
  name, and use `filter({ visible: true })` where the two layouts render different controls.
- CI (`.github/workflows/ci.yml`) runs typecheck, lint, tests with coverage, the end-to-end journeys and
  `yarn audit`, which fails on any advisory, dev tools included. Keep it at 0: upgrade, or pin a
  patched transitive version in `resolutions`.

## Code map

| Path                           | Responsibility                                                                    |
| ------------------------------ | --------------------------------------------------------------------------------- |
| `pages/api/*.ts`               | API routes: method guard, session user, Joi validation, then a `lib/db/` call     |
| `lib/auth.ts`                  | NextAuth options, `getUserId` (the only source of the current user)               |
| `lib/db/account.ts`            | Account download and deletion (`/api/account`), `accountExists`                   |
| `lib/monitoring.ts`            | Sentry options (what reports may carry), `reportError`                            |
| `lib/i18n/`                    | Texts in English (`en.ts`) and Italian (`it.ts`), `useT`, the language switch     |
| `instrumentation*.ts`          | Sentry init on the server and in the browser; off without `NEXT_PUBLIC_SENTRY_DSN` |
| `pages/privacy.tsx`            | The privacy policy: what is stored and sent, kept in step with the code           |
| `lib/guards.ts`                | `allowMethods`, `requireJson`                                                     |
| `lib/validation.ts`            | `queryString`, `parseObjectId`, `LIMITS` (from `lib/limits.ts`)                   |
| `lib/db/`                      | Server-only queries on binders, wishlists, portfolios, sets                       |
| `lib/mirror.ts`                | Keeps a binder and its linked wishlist in step                                    |
| `lib/portfolio.ts`             | Recomputes a user's portfolio totals after binder changes                         |
| `lib/db/offers.ts`             | The Offers tab: a version's listings (`/api/offers`), read from the scraper's `offers` |
| `lib/rate-limit.ts`            | Fixed-window limits in `rate-limits`; `limitAddress` for public routes            |
| `lib/demo-collection.ts`       | Demo mode for signed-out visitors, in localStorage only                           |
| `lib/api-fetch.ts`, `offline*` | Client API boundary; serves reads from the IndexedDB snapshot in offline mode     |
| `public/offline-sw.js`         | Service worker: app shell cache, never caches `/api/`                             |
| `redux/slices/`                | One slice per resource; picks demo, offline or API                                |
| `containers/`, `components/`   | Page-level containers; shared atoms and organisms                                 |
| `types/mongodb.ts`             | Document types, mirrored from the backend's `src/modules/mongodb/types/`          |
| `scripts/collection-rules.mjs` | Validators and indexes, applied by `yarn db:setup` and by the db tests            |

## Invariants to preserve

- **Ownership**: the user always comes from `getUserId(req, res)`, never from the request. Every
  query on `binders`, `wishlists`, `binder-items`, `wishlist-items` and `portfolios` filters by that
  `user`, items included (by their own `user`, not only through their list). The `?user=` query
  param the client sends to collection routes is not authentication: never use it to select data.
  Catalog routes (`cards`, `sealed`, `sets`, `prices`, `historic-prices`, `offers`, `search`) are public and
  take no user: keep them cacheable and rate limit per address (`limitAddress`) what isn't.
- **Input**: query params go through `queryString` / `parseObjectId` (arrays and objects rejected);
  bodies through a Joi schema, and only the value `validated()` returns reaches a query (never `req.body`),
  so no operators or unknown fields can be injected. A POST route with several actions picks one handler by
  the body's key, each with its own schema (`pages/api/binders.ts`). Respect `LIMITS` (names, lists per user, items per list, batch sizes).
- **CSRF**: every write route calls `requireJson`. New writes must use POST/DELETE with JSON, never
  GET.
- **Prices**: an item's `historicPrice` must be one of that item's own versions
  (`pricesMatchItems`); set binders only accept cards of their set (`itemsFitSet`).
- **Linked lists**: a linked binder/wishlist pair is kept in step by `lib/mirror.ts` (missing in the
  binder = wanted in the wishlist). Moves between lists run in a transaction (`inTransaction`).
- **Portfolio**: call `updatePortfolio(user)` after any change to binder contents; its failure only
  logs. It recomputes the totals from scratch at the latest prices (MongoDB works out the prices and sums):
  don't turn it into a running sum, which would drift and keep old prices.
- **Account deletion**: `deleteAccount` (`lib/db/account.ts`) deletes every user-owned collection in one transaction,
  and `exportAccount` returns all of it. A new collection holding user data must be added to both, and to
  `tests/db/account.test.ts`. `getUserId` returns null for a session whose user was deleted: writes always look
  the account up, reads may trust a lookup of the last minute on the same instance (`accountExists`).
- **Privacy**: `pages/privacy.tsx` lists the personal data, cookies, browser storage and providers. A change to any of
  them (a new field, host, cookie or storage key) updates the page and its date.
- **Monitoring**: errors that are caught and logged go through `reportError`, not `console.error`, on the server.
  Sentry events never carry personal data: keep `sendDefaultPii: false` and the scrubbing in `beforeSend`, and don't
  add tracing or session replay without updating the privacy policy. Browser events use the `/monitoring` tunnel, so
  the CSP needs no Sentry host.
- **Users**: one `users` document per Google account, enforced by a unique index on
  `{ provider, providerId }`; `upsertUser` retries once when a concurrent first sign-in wins.
- **Demo and offline**: signed-out visitors (`DEMO_USER`) never reach the database. Demo mode
  follows the server's rules and answers (see the parity test). Every client
  API call goes through `apiFetch`; offline mode is read-only and must never fall back to live
  data. Personal API responses are never cached (no `Cache-Control: public` on user data).
- **Catalog is read-only**: `cards`, `sealed`, `sets`, the price collections and `offers` belong to
  the scraper. Their shape changes there first: mirror them in `types/mongodb.ts`.
- **CSP** (`next.config.js`): the only inline script is the theme one, allowed by hash. A new
  external image or API host must be added to `img-src` / `connect-src`. Do not add
  `'unsafe-inline'` or `'unsafe-eval'` to production `script-src`.
- **External URLs** from the database go into `href`/`src` only if they start with `https://`, and
  links open with `rel="noopener noreferrer"`.

## Design artifacts

The design lives in two claude.ai artifacts, and they must always describe the code as it is:

- **binderly - website** (`https://claude.ai/artifact/T6vVVKuXcdcpdwTaUgS7aZ`): the screens. Pages Light, Dark and
  Pokémon show what is shipped; the Concept page shows the next version, still to implement.
- **binderly - system design** (`https://claude.ai/artifact/FzCgS6Kuuy5xUeyNWdPREn`): tokens, components (`components/atoms`,
  shared organisms) and the README of the design system.

Every change to the code is reported in the artifacts in the same task, before it is called done:

- A screen that looks or behaves differently (layout, a new section, states, texts) updates its boards on the website
  artifact, in every theme page it appears on. A concept that ships moves from the Concept page to the shipped pages.
- A new or changed component, token or color updates the system design (its `components/<Name>/` README and preview,
  `tokens.json`) and the copy of the tokens in the website artifact (`project/ds/binderly/tokens.json`).
- A change with no visible effect (a refactor, a query, a test) needs no new board, but a rule the designs show (a limit,
  a label, what a number means) changed in code changes there too.
- Artifacts are edited with the claude-artifacts tools: read the type's `SKILL.md` first, change only the project's own
  files, and say in the final report which boards and components were updated. If an artifact can't be updated, say so.

## Conventions

- TypeScript `strict`. Imports use the `@/` alias.
- Prettier (`.vscode/settings.json`): double quotes, print width 180.
- Short comments that explain why, above the code they describe; same density as the surrounding
  files. Server-only modules start with a `// Server only: ...` line.
- API errors: `res.status(4xx).json({ message })` with a user-readable message, in English: the client translates
  the ones it shows through `t.error` (the `ERRORS` of `lib/i18n/it.ts`), so a new one shown to users goes there too.
- UI texts live in `lib/i18n/en.ts` and `lib/i18n/it.ts`, never inline: components read them with `useT()`, `lib/`
  code with `messages()`. A text added to `en.ts` must be added to `it.ts` (the typecheck and `tests/i18n.test.ts`
  fail otherwise). Prices and dates go through `eur`/`pct` and `intlLocale()`, not a fixed locale. The server
  renders English; the language picked in Settings (localStorage `locale`) or the browser's applies on hydration.
- Commits: conventional style (`feat:`, `fix(db):`, `refactor(atoms):`, `test:`), with no
  co-author trailers.
