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
app/page.js            the home page (server-rendered) + app/landing.css
app/(site)/            login, account, admin, thank-you, privacy, terms + account.css
app/api/*/route.js     one thin wrapper per endpoint
server/api/*.js        the endpoint logic (plain Node handlers, unit-tested)
server/api/_lib/       Supabase auth and database, orders, payments, input checks
server/adapter.js      Next Request/Response ↔ Node-style handler: body limit, rate limit, clean errors
components/landing/    the home page's interactive parts: header, calculator, checkout, FAQ, steps, 3D scene
lib/pricing.js         every price (the page and the payment API both read it)
supabase/schema.sql    tables, security, triggers
scripts/               fake services for local use, backup
tests/                 node --test
```

The home page is HTML straight from the server. The calculator, checkout, header, FAQ and steps are small client components. The 3D car (three.js, its own chunk) starts after the page has loaded; until it is ready, and wherever it cannot run (no WebGL, data saver, slow connection), the hero shows the same car as a photo.

## What's in the page

- Scroll choreography: the car drives in, turns with each section, crosses the screen in "How it works", jumps out of frame in "Coaching" and comes back for the final call to action.
- Drag to rotate the car in the hero, paint swatches, boost flame and wheel spin tied to scroll speed.
- Boost calculator with rank sliders, playlist and extras (the last quote is remembered), and a checkout through Stripe or PayPal.
- Responsive down to phones; respects reduced-motion settings.

## Payments (Stripe and PayPal)

Checkout opens from the calculator, the closing quote card and the coaching plans. The buyer gives an email, their Epic Games display name (never a password) and confirms they are 18+ (or have a parent's consent), accept the terms and ask for the service to start straight away (which ends the right of withdrawal once it is fully delivered), then pays on Stripe's or PayPal's own page.

- `server/api/checkout.js` re-prices the order on the server from `lib/pricing.js` (the browser's price is never used) and returns the Stripe Checkout or PayPal URL.
- Both providers only **authorize** the amount: Stripe with `capture_method=manual`, PayPal with `intent=AUTHORIZE` (authorized in `server/api/paypal-return.js`). Capture it once a booster or coach accepts: from the admin panel or, without accounts, from the Stripe or PayPal dashboard. Stripe card holds expire after about 7 days; PayPal authorizations have a 3-day honor period.
- `server/api/stripe-webhook.js` checks Stripe's signature and, like the PayPal return, posts each new order to `ORDER_WEBHOOK_URL` (a Discord channel webhook works) and to the function logs. With accounts on, it also moves the order to "authorized" in the database.
- `/grazie` and `/annullato` are the return pages.

Setup: add the variables from `.env.example`, create the Stripe webhook endpoint `https://<site>/api/stripe-webhook` for `checkout.session.completed`, and test with Stripe test keys and `PAYPAL_ENV=sandbox` before going live. Stripe and PayPal accounts must belong to an adult, and both have rules on gaming-related services: check their terms before going live.

## Accounts and the admin panel

Pages: `/accedi` (sign in, create account, password recovery), `/account` (profile, own orders, and for boosters the orders assigned to them), `/admin` (admins only: orders and users).

Order life: `pending` (checkout opened) → `authorized` (the customer's money is held) → `assigned` (the admin picked a booster) → `active` (the admin charged it) → `completed`. `canceled` releases the hold, and is possible until the money is taken. The admin panel's buttons call Stripe's and PayPal's capture and cancel APIs, so nothing has to be done from their dashboards (refunds of charged orders still are). Every step is also written to `order_events` (shown as "Storico").

Roles: `customer` (default), `booster` (appears in the "choose booster" list and sees their assigned orders), `admin` (everything, and admins can also be assigned as boosters). Roles live in the database only; the admin panel changes them. Admins can also suspend accounts.

How it is built: Supabase Auth and Postgres, used only from the server with `fetch` (no SDK). The browser never gets a Supabase key or token: login goes through `/api/auth`, which keeps the session in `HttpOnly` cookies. Every write checks a custom header and the origin (CSRF), and the role is read from the database on each request. The tables have row level security on and no public policies, so the publishable key cannot read or write them.

Setup:

1. Create a Supabase project (pick an EU region), then Project Settings → API Keys: copy the project URL, the publishable key and the secret key.
2. SQL Editor → paste `supabase/schema.sql` → Run (Supabase warns about "destructive operations": those are the `drop trigger if exists` lines for the script's own objects). When creating the project, leaving "Grant API access to new tables automatically" off is fine: the script grants the server what it needs.
3. Authentication → URL Configuration: set Site URL to your site and add `https://<site>/accedi**` under Redirect URLs (confirmation and reset links come back there with a query string, so the `**` matters). Authentication → Providers → Email: keep "Confirm email" on. Supabase's built-in email sender is limited to a few messages an hour: for real traffic add your own SMTP under Authentication → SMTP.
4. Vercel → Environment Variables: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`. Redeploy.
5. Create your account on the site, confirm the email, then in the SQL Editor run `update public.profiles set role = 'admin' where lower(email) = lower('your@email');`. Reload `/admin`. From the Utenti tab you can make other people boosters.

Until the three Supabase variables are set, accounts are off: checkout stays a guest checkout and `/admin` answers "not active".

## Privacy and terms

`/privacy` and `/termini` describe what the site really does (Supabase in the EU, Vercel, Stripe, PayPal, two session cookies, two browser-storage keys, authorize-then-capture payments, refunds per undelivered level, withdrawal right). They need to say **who** sells the service: set `LEGAL_NAME`, `LEGAL_EMAIL` and `LEGAL_ADDRESS` (and `LEGAL_VAT` if you have one) in the Vercel environment and redeploy; until then both pages show a warning in place of the details. They are a solid template written from how the site works, not legal advice: have an accountant or lawyer read them once before you sell to the public, in particular the VAT, withdrawal and refund wording for your own situation.

## Running it for real customers

- **Rate limiting.** `server/ratelimit.js` caps sign-in, checkout, admin and account writes per client address, but it lives in each serverless instance's memory, so it is a best-effort brake, not a guarantee. For a hard limit add a rule under Vercel → Firewall (rate limit `/api/*`, for example 60 requests a minute per IP). Supabase also rate-limits sign-ups and password emails on its side.
- **Timeouts and limits.** Every call to Supabase, Stripe and PayPal has a deadline (`server/api/_lib/net.js`), request bodies are capped (64 KB, the Stripe webhook 512 KB), and the lists are capped too (the admin sees the newest 150 orders and 1000 users, a customer their newest 100 orders). That is plenty to start; add paging if you outgrow it.
- **Double payments.** Payment is authorize-then-capture, orders move through conditional updates, and capture carries an idempotency key: clicking twice, a retried webhook or two admins at once cannot charge twice.
- **Health.** `GET /api/health` answers `{ ok, database }` (200, or 503 when the database is down). Point a free uptime monitor at it (UptimeRobot, Better Stack) to get an email when the site or the database stops answering.
- **Backups.** Supabase's free plan has **no automatic backups**. `npm run backup` (needs `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in the environment) writes a read-only JSON export of all tables to `backups/` (gitignored: it contains customers' emails and orders, keep it private). Run it regularly, or upgrade Supabase to Pro for daily backups. Test a restore at least once.
- **Errors.** Failures are logged with `console.error` and appear in Vercel → Logs; the Hobby plan keeps them only briefly. Add a log drain or an error tracker if you want history.
- **Spending.** Vercel Hobby and Supabase Free stop at their limits instead of billing overage. If you upgrade, set Vercel's spend management and Stripe's radar rules first.
- **Email.** Add your own SMTP in Supabase before real traffic (see Accounts, step 3).

## Editing

- Prices: `lib/pricing.js` (rank table, playlists, extras, bundle discount, coaching). The page and the payment API both read it. Coaching prices are also written in the coaching cards in `app/page.js`.
- Car framing per section: the `DESK` (desktop) and `MOB` (phone) tables in `components/landing/scene.js`.
- Model: the `MODEL` object in `components/landing/scene.js` (path, forward axis, wheel nodes, paint material, boost nozzle). The file is `public/octane.glb`.

## Credits

- "Octane - Rocket League Car" 3D model by [Jako](https://sketchfab.com/fairlight51), from [Sketchfab](https://sketchfab.com/3d-models/octane-rocket-league-car-9910f0a5d158425bbc7deb60c7a81f69), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Compressed with glTF-Transform (meshopt geometry, WebP textures); no other changes.
- Aerial is not affiliated with, endorsed or sponsored by Psyonix LLC or Epic Games. Rocket League and Octane are trademarks of Psyonix LLC.
