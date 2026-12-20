# Security

## Reporting a vulnerability

Please report it privately, not in a public issue: open the **Security** tab of this repository and choose
**Report a vulnerability**. Include what you found, where, and how to reproduce it. You will get an answer as
soon as possible, and a fix before anything is made public.

Please do not test against other people's accounts or orders, send spam through the sign-up or password forms,
or run load tests: the site has real customers.

## What is protected, and how

- **Payments** are authorized first and charged only when a booster accepts. Prices are computed on the server;
  the Stripe webhook is signature-checked and only moves an order forward when Stripe's total equals the order's.
- **Accounts** use Supabase Auth. The browser never holds a Supabase key or token: sessions are `HttpOnly`
  cookies, every state-changing request needs a custom header plus a same-origin check, and roles are read from
  the database on every request.
- **Database**: row level security on every table with no public policies, the public key can read and write
  nothing, the database refuses edits to an order's owner or amount and any illegal status step, and role or
  suspension changes go into an append-only audit log.
- **Abuse limits** on sign-in, sign-up, password recovery and checkout are shared by every server instance;
  passwords from the common lists are refused; resetting a password ends the account's other sessions.
- **Browser**: strict Content-Security-Policy, HSTS, no framing, no sniffing, isolated window context.

The full list, and what is left to the hosting dashboards, is in the README.
