# Aerial — Rocket League boosting

A single-page, scroll-driven site for a Rocket League boosting and coaching service. The Octane sits at the centre of the page in a live 3D scene and moves with the scroll.

No build step: it is one static `index.html` plus the 3D model. Libraries (three.js, Lenis, Archivo font) load from public CDNs.

## Run locally

```bash
npx serve .
```

Open the printed URL. The page has to be served over HTTP (not opened as a file) so the model can load.

## Deploy on Vercel

Import this repository at vercel.com/new. Framework preset: **Other**, no build command, output directory `.`. Every push to `main` redeploys.

## What's in the page

- Scroll choreography: the car drives in on load, turns with each section, crosses the screen in "How it works", jumps out of frame in "Coaching" and comes back for the final call to action.
- Drag to rotate the car in the hero, paint swatches, boost flame and wheel spin tied to scroll speed.
- Boost calculator with rank sliders, playlist and extras, and a checkout through Stripe or PayPal (see Payments).
- Responsive down to phones; respects reduced-motion settings.

## Payments (Stripe and PayPal)

Checkout opens from the calculator, the closing quote card and the coaching plans. The buyer gives an email, their Epic Games display name (never a password) and confirms they are 18+ or have a parent's consent, then pays on Stripe's or PayPal's own page.

- `api/checkout.js` re-prices the order on the server from `pricing.js` (the browser's price is never used) and returns the Stripe Checkout or PayPal URL.
- Both providers only **authorize** the amount: Stripe with `capture_method=manual`, PayPal with `intent=AUTHORIZE` (authorized in `api/paypal-return.js`). Capture it once a booster or coach accepts: from the admin panel (see Accounts) or, without accounts, from the Stripe or PayPal dashboard. Stripe card holds expire after about 7 days; PayPal authorizations have a 3-day honor period.
- `api/stripe-webhook.js` checks Stripe's signature and, like the PayPal return, posts each new order to `ORDER_WEBHOOK_URL` (a Discord channel webhook works) and to the function logs. With accounts on, it also moves the order to "authorized" in the database.
- `/grazie` and `/annullato` are the return pages.

Setup on Vercel: add the variables from `.env.example` under Project → Settings → Environment Variables, create the Stripe webhook endpoint `https://<site>/api/stripe-webhook` for `checkout.session.completed`, and test with Stripe test keys and `PAYPAL_ENV=sandbox` before going live. Stripe and PayPal accounts must belong to an adult, and both have rules on gaming-related services: check their terms before going live.

## Accounts and the admin panel

Pages: `/accedi` (sign in, create account, password recovery), `/account` (profile, own orders, and for boosters the orders assigned to them), `/admin` (admins only: orders and users).

Order life: `pending` (checkout opened) → `authorized` (the customer's money is held) → `assigned` (the admin picked a booster) → `active` (the admin charged it) → `completed`. `canceled` releases the hold, and is possible until the money is taken. The admin panel's buttons call Stripe's and PayPal's capture and cancel APIs, so nothing has to be done from their dashboards (refunds of charged orders still are). Every step is also written to `order_events` (shown as "Storico").

Roles: `customer` (default), `booster` (appears in the "choose booster" list and sees their assigned orders), `admin` (everything). Roles live in the database only; the admin panel changes them. Admins can also suspend accounts.

How it is built: Supabase Auth and Postgres, used only from the serverless functions with `fetch` (no SDK, no build step). The browser never gets a Supabase key or token: login goes through `/api/auth`, which keeps the session in `HttpOnly` cookies. Every write checks a custom header and the origin (CSRF), and the role is read from the database on each request. The tables have row level security on and no public policies, so the publishable key cannot read or write them.

Setup:

1. Create a Supabase project (pick an EU region), then Project Settings → API Keys: copy the project URL, the publishable key and the secret key.
2. SQL Editor → paste `supabase/schema.sql` → Run (Supabase warns about "destructive operations": those are the `drop trigger if exists` lines for the script's own objects). When creating the project, leaving "Grant API access to new tables automatically" off is fine: the script grants the server what it needs.
3. Authentication → URL Configuration: set Site URL to your site and add `https://<site>/accedi**` under Redirect URLs (confirmation and reset links come back there with a query string, so the `**` matters). Authentication → Providers → Email: keep "Confirm email" on. Supabase's built-in email sender is limited to a few messages an hour: for real traffic add your own SMTP under Authentication → SMTP.
4. Vercel → Environment Variables: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`. Redeploy.
5. Create your account on the site, confirm the email, then in the SQL Editor run `update public.profiles set role = 'admin' where lower(email) = lower('your@email');`. Reload `/admin`. From the Utenti tab you can make other people boosters.

Until the three Supabase variables are set, accounts are off: checkout stays a guest checkout and `/admin` answers "not active".

Try everything locally without Supabase, Stripe or PayPal: `node scripts/dev-server.js` serves the site on `http://127.0.0.1:3111` with an in-memory fake of both (seeded demo accounts are printed in the console; nothing is stored).

Tests: `node --test tests` (pricing, input validation, the Stripe and PayPal requests with `fetch` mocked, webhook signatures, and accounts, roles, the order flow and the admin actions against a fake Supabase).

## Editing

- Prices: `pricing.js` (rank table, playlists, extras, bundle discount, coaching). The page and the payment API both read it. Coaching prices are also written in the coaching cards in `index.html`.
- Car framing per section: the `DESK` (desktop) and `MOB` (phone) tables in `index.html`.
- Model: the `MODEL` object in `index.html` (path, forward axis, wheel nodes, paint material, boost nozzle).

## Credits

- "Octane - Rocket League Car" 3D model by [Jako](https://sketchfab.com/fairlight51), from [Sketchfab](https://sketchfab.com/3d-models/octane-rocket-league-car-9910f0a5d158425bbc7deb60c7a81f69), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Compressed with glTF-Transform (meshopt geometry, WebP textures); no other changes.
- Aerial is not affiliated with, endorsed or sponsored by Psyonix LLC or Epic Games. Rocket League and Octane are trademarks of Psyonix LLC.
