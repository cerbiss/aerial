# Aerial — Rocket League boosting

A scroll-driven site for a Rocket League boosting and coaching service. The Octane sits at the centre of the page in a live 3D scene and moves with the scroll. Boost calculator, checkout through Stripe or PayPal, customer accounts and an admin panel.

Built with **Next.js 16** (App Router, React 19) in plain JavaScript. Hosted on Vercel; the database and sign-in are Supabase.

## Run locally

```bash
npm install
npm run dev          # http://localhost:3000
```

Without any keys the site runs as a guest checkout (no accounts). To try **everything** (accounts, the admin panel, payments) without Supabase, Stripe or PayPal:

```bash
npm run dev:fake     # http://127.0.0.1:3111, in-memory fakes, nothing is stored
```

The seeded accounts are printed in the console (password `dev-password-123`, all `@aerial.test`: `admin@`, `ace@` and `zen@` are the admin and boosters, `luca@` and `sara@` are customers). To see the production build the same way: `npm run build && npm run start:fake`.

Tests: `npm test` (pricing, input validation, the Stripe and PayPal requests with `fetch` mocked, webhook signatures, accounts, roles, the order flow, the admin actions against a fake Supabase, the route adapter and the backup script).

## Deploy on Vercel

Import the repository at vercel.com/new. `vercel.json` already says `framework: nextjs`, so no settings are needed. Every push to `main` redeploys; every other branch gets a preview URL (previews have no Supabase variables, so they run as guest checkout unless you add them to the Preview environment too). Add the variables from `.env.example` under Project → Settings → Environment Variables.

## How it is organised

```
app/[lang]/            every page, once per language; theme.css holds the colours of both themes
app/[lang]/page.js     the home page (server-rendered) + landing.css
app/[lang]/(site)/     login, account, admin, thank-you, privacy, terms + account.css
app/api/*/route.js     one thin wrapper per endpoint
server/api/*.js        the endpoint logic (plain Node handlers, unit-tested)
server/api/_lib/       Supabase auth and database, orders, chat, payments, input checks
server/adapter.js      Next Request/Response ↔ Node-style handler: body limit, rate limit, clean errors
components/landing/    the home page's interactive parts: header, calculator, checkout, FAQ, steps, 3D scene
lib/pricing.js         every price (the page and the payment API both read it)
server/api/_lib/partners.js   streamer links: the discount, the shares, the payments noted
lib/i18n.js            languages; the English texts are in lib/messages/en.json
lib/boot.js            the two small scripts that set theme and language before the first paint
supabase/schema.sql    tables, security, triggers
scripts/               fake services for local use, backup
tests/                 node --test
```

The home page is HTML straight from the server. The calculator, checkout, header, FAQ and steps are small client components. The 3D car (three.js, its own chunk) starts after the page has loaded; until it is ready, and wherever it cannot run (no WebGL, data saver, slow connection), the hero shows the same car as a photo.

## Languages and themes

Italian lives at `/`, English at `/en` (same page names: `/en/accedi`, `/en/privacy`…). The texts are written in Italian in the code, `t('Accedi')`, and that text is the key in `lib/messages/en.json`. `npm test` fails when a text or a server message has no English version, or when a translation is left over, so change the two together. The long legal texts are components: `components/legal/*It.js` and `*En.js`. Orders are always saved with the Italian title; the site shows it translated. To add a language: a new file in `lib/messages`, then `LANGS` and the maps in `lib/i18n.js` and `lib/messages.js`, and the legal texts.

The language is never guessed from the browser: a visitor whose browser is not in Italian sees a "View this page in English" link in the hero, and a choice is remembered. Light or dark follows the device until the visitor presses the toggle. Colours are only ever the tokens in `app/[lang]/theme.css`.

## What's in the page

- Scroll choreography: the car drives in, turns with each section, crosses the screen in "How it works", jumps out of frame in "Coaching" and comes back for the final call to action.
- Drag to rotate the car in the hero, paint swatches, boost flame and wheel spin tied to scroll speed.
- Boost calculator with rank sliders, playlist and extras (the last quote is remembered), and a checkout through Stripe or PayPal.
- Responsive down to phones; respects reduced-motion settings.

## Payments (Stripe and PayPal)

Checkout opens from the calculator, the closing quote card and the coaching plans. The buyer gives an email, their Epic Games display name (never a password) and confirms they are 18+ (or have a parent's consent), accept the terms and ask for the service to start straight away (which ends the right of withdrawal once it is fully delivered), then pays on Stripe's or PayPal's own page.

- `server/api/checkout.js` re-prices the order on the server from `lib/pricing.js` (the browser's price is never used) and returns the Stripe Checkout or PayPal URL.
- The buyer is **charged at once**: Stripe with the methods in `STRIPE_METHODS` (`server/api/_lib/pay.js`) that are also switched on in Stripe → Settings → Payment methods (card, PayPal, Link, Satispay, Amazon Pay; Apple Pay and Google Pay come with the card on devices that have them), PayPal with `intent=CAPTURE`, captured in `server/api/paypal-return.js`. Holding the amount and charging later was dropped because a card hold lapses after about 7 days, less than many orders take.
- Money goes back with a **refund**, from the admin panel only: all of it, or the part not delivered (`refundFor` in `lib/pricing.js` works it out from the rank that was reached). Refund from the panel, not from the Stripe or PayPal dashboard, or the site will not know. The providers keep their fees, and Stripe takes refunds out of the account's balance: leave some there before paying out to the bank.
- `server/api/stripe-webhook.js` checks Stripe's signature, moves the order to "paid" and, like the PayPal return, posts it to `ORDER_WEBHOOK_URL` (a Discord channel webhook works) and to the function logs.
- Every Stripe call names the API version it was written for (`STRIPE_VERSION` in `server/api/_lib/pay.js`), so a change on Stripe's side cannot break payments by itself. The fakes refuse any parameter that version does not have (`tests/stripe-params.json`, taken from github.com/stripe/openapi). When the payment page cannot be opened, the reason is in the order's "Storico" in the admin panel.
- PayPal inside Stripe needs nothing here: turn it on in Stripe. The separate PayPal button on the site is offered only when `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET` are set.
- `/grazie` and `/annullato` are the return pages.

Setup: add the variables from `.env.example`, create the Stripe webhook endpoint `https://<site>/api/stripe-webhook` for `checkout.session.completed`, and test with Stripe test keys and `PAYPAL_ENV=sandbox` before going live. Stripe and PayPal accounts must belong to an adult, and both have rules on gaming-related services: check their terms before going live.

## Accounts and the admin panel

Pages: `/accedi` (sign in, create account, password recovery), `/account` (profile, own orders, and for boosters the orders assigned to them), `/admin` (admins only: orders and users).

Order life: `pending` (checkout opened) → `paid` → `assigned` (the admin picked a booster or coach) → `active` (the booster pressed "Ho iniziato") → `delivered` (pressed "Ho finito") → `completed`. The customer has the last word on `delivered`: "Sì, è completato" closes it, "Non ancora" reopens it with a message in the chat, and with no answer it closes by itself after 3 days. `refunded` is a full refund; after a partial one the order closes as `completed` with the refunded part shown. `canceled` is only for orders nobody paid. Boosters never see money. Every step is written to `order_events` (shown as "Storico").

Roles: `customer` (default), `booster` (appears in the "choose booster" list and sees their assigned orders), `admin` (everything, and admins can also be assigned as boosters). Roles live in the database only; the admin panel changes them. Admins can also suspend accounts.

How it is built: Supabase Auth and Postgres, used only from the server with `fetch` (no SDK). The browser never gets a Supabase key or token: login goes through `/api/auth`, which keeps the session in `HttpOnly` cookies. Every write checks a custom header and the origin (CSRF), and the role is read from the database on each request. The tables have row level security on and no public policies, so the publishable key cannot read or write them.

Setup:

1. Create a Supabase project (pick an EU region), then Project Settings → API Keys: copy the project URL, the publishable key and the secret key.
2. SQL Editor → paste `supabase/schema.sql` → Run (Supabase warns about "destructive operations": those are the `drop trigger if exists` lines for the script's own objects). The file is safe to run again: do it after every update that changes it (it adds the order guard, the audit log and the shared rate limiter). When creating the project, leaving "Grant API access to new tables automatically" off is fine: the script grants the server what it needs.
3. Authentication → URL Configuration: set Site URL to your site and add `https://<site>/accedi**` under Redirect URLs (confirmation and reset links come back there with a query string, so the `**` matters). Authentication → Providers → Email: keep "Confirm email" on. Supabase's built-in email sender is limited to a few messages an hour: for real traffic add your own SMTP under Authentication → SMTP.
4. Vercel → Environment Variables: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`. Redeploy.
5. Create your account on the site, confirm the email, then in the SQL Editor run `update public.profiles set role = 'admin' where lower(email) = lower('your@email');`. Reload `/admin`. From the Utenti tab you can make other people boosters.

Until the three Supabase variables are set, accounts are off: checkout stays a guest checkout and `/admin` answers "not active".

## Streamer links

`/r/<name>` (`/en/r/<name>` for the English site) is a streamer's link. Whoever opens it gets a discount on their **first order**, whatever it is (5% unless changed), and lands on the coaching plans; the streamer gets a share of that order. One rule: **no discount, no share**, so each customer earns a streamer one share. An order never paid, or refunded in full, does not count as the first (`hasBought` in `partners.js`). The last link opened wins. The discount lasts for the visit (a session cookie, `aerial_da`, that never counts for more than a day); the page asks whether to remember it for 30 days (`components/landing/LinkNotice.js`), because the same cookie also pays the streamer. Only after a yes does it last 30 days and, for accounts, go on the profile, so it survives a sign-up confirmed on another device. Nobody gets a discount or a share on their own orders.

Whoever comes from a link is credited to that streamer: the order form says so and it cannot be taken off (`applyTo` in `partners.js` refuses an order that disagrees with the link); only another streamer's link, opened later, replaces it. Not everybody uses the link, so the others see an **optional** field, "Ti ha mandato uno streamer?" (`components/landing/FoundUs.js`): the name is checked by `/api/streamer` and gives the same discount; the names are never listed, and the hint does not mention a discount, or anybody could pick one for it. A name we do not know is saved as typed, the order goes ahead at full price after a warning, and the admin can give it to the right streamer afterwards with the "Streamer" button on the order (share only, no discount). Customers who have ordered before are not asked. What was typed is in `orders.source_name`; `orders.source` is `link`, `streamer` or empty.

The admin makes links under `/admin` → Streamer: name, address (it can never change: it is in the streamer's videos), the email of the streamer's account (optional), who brought them in, and three percentages: the customer's discount, the streamer's share, the share of whoever brought them in (one level only). An order keeps the percentages it was made with (`orders.partner_pct`, `finder_pct`, `discount_cents`; the database refuses to change them on an order that had a discount), so new terms only touch new orders.

Shares are a percentage of what is left after refunds and the payment fee (`FEE` and `shareOf` in `lib/pricing.js`: 1.5% + 0.25 €, Stripe's price for European cards; a card that costs more is on the house). They count as earned when the order is `completed`. Totals are worked out from the orders every time, so a refund lowers them by itself, even below zero if the streamer had already been paid.

The site sends no money. Pay the streamer outside, then press "Segna pagato": it adds a row to `partner_payouts`, which can only be added to (undoing one adds the opposite row). A streamer with an account sees their link, the sums and the orders behind them on `/account`, with nothing about the customers.

It needs the `partners` and `partner_payouts` tables: run `supabase/schema.sql` again. Until then every `/r/` address is just the home page. In Italy a paid link is advertising and has to be labelled as such ("Pubblicità", "ADV").

## The chat inside an order

From `paid` on, every order has a chat (`server/api/chat.js`, `components/account/Chat.js`): the customer on `/account`, the booster or coach under "Ordini assegnati a te", every admin on `/admin`. Nobody else gets in, and a booster who is replaced loses access with the order. It stays open until two weeks after completion; a refunded order's chat can only be read. The booster sees the customer's Epic name, never their account name or email.

There is no live connection: an open chat asks for news every 5 seconds (15 when it is quiet, never while the tab is hidden), and the order lists refresh their unread counts once a minute. Messages are plain text up to 1000 characters, 20 a minute per person, and can only be added (the server has no permission to edit or delete them). Something that looks like a password is refused. When a customer starts writing, `ORDER_WEBHOOK_URL` gets one line with the order number, not the text. There are no email notifications yet: that needs the custom SMTP.

It needs the `order_messages` and `order_reads` tables: run `supabase/schema.sql` again. Until then the chat button simply does not appear.

## Privacy and terms

`/privacy` and `/termini` describe what the site really does (Supabase in the EU, Vercel, Stripe, PayPal, two session cookies, the cookie of a streamer link, five browser-storage keys, payment up front, refunds per undelivered level, withdrawal right). They need to say **who** sells the service: set `LEGAL_NAME`, `LEGAL_EMAIL` and `LEGAL_ADDRESS` (and `LEGAL_VAT` if you have one) in the Vercel environment and redeploy; until then both pages show a warning in place of the details. They are a solid template written from how the site works, not legal advice: have an accountant or lawyer read them once before you sell to the public, in particular the VAT, withdrawal and refund wording for your own situation.

## Running it for real customers

- **Rate limiting, two layers.** The strict limits (sign-in 30 a ten minutes per address and 8 per address + email, sign-up 5 an hour per address, password emails 5 an hour per address and 3 per mailbox, checkout 12 an hour per account) are counted in Postgres (`public.rate_limits`, one atomic call to `rate_limit_hit`, see `schema.sql`), so every serverless instance shares them; keys are hashed, no email or address is stored. If you have not run the updated `schema.sql` yet they fall back to `server/ratelimit.js`, which lives in each instance's memory and is only a best-effort brake. That in-memory limiter also caps every API route per address (reads and writes separately). On top of both, add a rule under Vercel → Firewall (rate limit `/api/*`, for example 60 requests a minute per IP). Supabase also rate-limits sign-ups and password emails on its side.
- **Timeouts and limits.** Every call to Supabase, Stripe and PayPal has a deadline (`server/api/_lib/net.js`), request bodies are capped (64 KB, the Stripe webhook 512 KB), and the lists are capped too (the admin sees the newest 150 orders and 1000 users, a customer their newest 100 orders). That is plenty to start; add paging if you outgrow it.
- **Double payments and refunds.** Orders move through conditional updates and a refund is reserved in the database before the provider is asked, with an idempotency key: clicking twice, a retried webhook or two admins at once cannot refund twice.
- **Health.** `GET /api/health` answers `{ ok, database }` (200, or 503 when the database is down). `.github/workflows/uptime.yml` asks it twice an hour and GitHub emails you when it fails. For minute-by-minute checks point a free uptime monitor at it (UptimeRobot, Better Stack).
- **Backups.** Supabase's free plan has **no automatic backups**. `npm run backup` (needs `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in the environment) writes a read-only JSON export of all tables to `backups/` (gitignored: it contains customers' emails and orders, keep it private). Run it regularly, or upgrade Supabase to Pro for daily backups. Test a restore at least once.
- **Errors.** Failures are logged with `console.error` and appear in Vercel → Logs; the Hobby plan keeps them only briefly. Add a log drain or an error tracker if you want history.
- **Spending.** Vercel Hobby and Supabase Free stop at their limits instead of billing overage. If you upgrade, set Vercel's spend management and Stripe's radar rules first.
- **Email.** Add your own SMTP in Supabase before real traffic (see Accounts, step 3).

## Security

What the code and the database enforce (each point has a test in `tests/`, and the SQL was run against a real Postgres):

- **Payments.** Prices only come from `lib/pricing.js` on the server. The Stripe webhook checks the signature (any of several `v1` values, 5 minute tolerance) and moves an order from `pending` to `paid` only when Stripe says it is paid and its total and currency equal the order's; a mismatch leaves it `pending` and sends a ⚠️ message to `ORDER_WEBHOOK_URL` and the log.
- **The database refuses what the code must never do** (`orders_guard` in `schema.sql`): an order's owner, amount, currency, method, kind and streamer link never change, a status only moves along the order life above, and the refunded amount never goes down or above the price. To fix an order by hand: `alter table public.orders disable trigger orders_guard;`, edit, then `enable trigger orders_guard` again.
- **Audit log.** Role and suspension changes, and changes to streamer links, are written to `public.audit_log` (who, whom, what). The server can add rows and read them, never edit or delete.
- **Functions and tables.** Row level security with no public policy on every table, `revoke` from `anon` and `authenticated`, and `EXECUTE` on all helper functions revoked from the public API.
- **Sessions.** `HttpOnly`, `Secure`, `SameSite=Lax` cookies; resetting a password ends the account's other sessions; a suspended account is refused on its next request.
- **Supabase's own per-IP limits.** By default Supabase sees only our server's address, so its 30-sign-ins-per-5-minutes allowance is shared by every visitor. Set `SUPABASE_FORWARD_IP=1` after turning on "Enable IP address forwarding" (Authentication → Rate Limits) and sign-up, sign-in, recovery and refresh calls carry the visitor's own address (`sb-forwarded-for`, with the secret key, as Supabase requires).
- **Passwords.** 8 to 72 characters, and the most used passwords, runs (`12345678`, `qwertyui`), repeats and ones built from the email are refused (`server/api/_lib/passwords.js`).
- **Site address.** In production the links in emails and payment returns come from `SITE_URL` or Vercel's production domain, never from a request header.
- **Browser.** Content-Security-Policy (no framing, no plugins, same-origin only), HSTS, `nosniff`, no referrer leaks, cross-origin isolation headers, a locked-down Permissions-Policy.
- **Automation.** `.github/workflows/ci.yml` runs the tests, a production build and `npm audit` on every pull request; `codeql.yml` runs GitHub's code scanning; Dependabot opens pull requests for new dependency versions.

What only the dashboards can do (see the checklist in the pull request that added this section): turn on GitHub secret scanning and branch protection, a Vercel Firewall rate-limit rule, Supabase custom SMTP and its security advisor, two-factor sign-in on GitHub, Vercel, Supabase and Stripe, and a regular `npm run backup`. Known limits: the Content-Security-Policy still allows inline scripts (Next.js needs them without a per-request nonce), and the admin panel is protected by the admin's password only (no second factor yet).

## Editing

- Prices: `lib/pricing.js` (rank table, playlists, extras, bundle discount, coaching). The page and the payment API both read it. The cards read them from there too; only the three "Also available" services in `app/[lang]/page.js` have their price written in the page.
- Car framing per section: the `DESK` (desktop) and `MOB` (phone) tables in `components/landing/scene.js`.
- Model: the `MODEL` object in `components/landing/scene.js` (path, forward axis, wheel nodes, paint material, boost nozzle). The file is `public/octane.glb`.

## Credits

- "Octane - Rocket League Car" 3D model by [Jako](https://sketchfab.com/fairlight51), from [Sketchfab](https://sketchfab.com/3d-models/octane-rocket-league-car-9910f0a5d158425bbc7deb60c7a81f69), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Compressed with glTF-Transform (meshopt geometry, WebP textures); no other changes.
- Aerial is not affiliated with, endorsed or sponsored by Psyonix LLC or Epic Games. Rocket League and Octane are trademarks of Psyonix LLC.
