# Retiva on Make

The definition of Retiva's [Make custom app](https://developers.make.com/custom-apps-documentation),
kept as files in the layout of Make's "local development for apps":
`makecomapp.json` lists every component and the code files behind it.

```bash
node make/scripts/check.mjs   # from the repository root; no dependencies
```

The check catches what Make reports only at deploy or run time: a missing or
unreferenced code file, invalid JSON, a module pointing at a connection,
webhook or remote procedure that does not exist, a search module without a
limit, a group listing a module that is gone.

## What it offers

- **Connection:** API key, validated on `GET /v1/me`; the connection is
  labelled with the team's name. An advanced **API address** points a
  connection at another Retiva environment (API keys are live-only, so
  staging is the sandbox).
- **Instant triggers** (one dedicated webhook each, attached on `POST
/v1/hooks` and detached on `DELETE /v1/hooks/{uuid}`): Watch paid orders,
  vouchers issued by staff, redeemed vouchers, fully redeemed vouchers,
  cancelled redemptions, checked-in tickets, new loyalty members, loyalty
  stamps, completed loyalty cards, loyalty rewards, claimed coupons.
- **Actions:** Create a voucher or ticket, Redeem a voucher or check in a
  ticket, Cancel a redemption, Claim a coupon for a customer, Get a voucher or
  ticket (by code), Get an order.
- **Searches:** Search orders, Search customers.
- **Universal:** Make an API call.
- **Remote procedures** for the product, store and coupon-offer dropdowns,
  and for the price options of the product chosen in Create a voucher or
  ticket (a nested dropdown: it reloads when the product changes).

## How it differs from the Zapier and n8n connectors

- **Deliveries are checked by token, not by signature.** Make gives a custom
  app no access to the raw request body and documents no way to verify a
  signature, so `X-Retiva-Signature` cannot be checked there. Retiva therefore
  also sends each subscription's fixed `token` as `X-Retiva-Token`: attach
  keeps the token it gets back from `POST /v1/hooks`, and the webhook's
  `condition` drops a delivery whose header differs. Make's documentation does
  not say whether a value saved by attach is readable in that condition (as
  `data.token`), so the condition lets a delivery through when it finds no
  stored token; the first deploy has to confirm the token is there.
- **The idempotency key is a field the scenario owner maps**, as on Zapier.
- **Every amount carries a `decimal`** beside the minor units (`{ amount:
"10000", currency: "PLN", decimal: "100.00" }`), as in Zapier. The custom IML
  function `withDecimals` (`functions/with-decimals/`) adds it to every module
  and webhook output. Make switches custom functions on per user through its
  support (ticket #2405859, December 2026).
- **Redeem and Cancel run two requests**: a lookup by code, then the write
  shaped by the voucher's type.

## Tested against Make

Run on 17 December 2026 in Make (eu1) against production, team MG Internal,
with the app deployed as `retiva-rfhzp1`.

Confirmed:

- the connection, and that a wrong key shows the 401 message;
- the store, product and price option dropdowns (the price options reload
  with the chosen product);
- Search orders, with `decimal` next to every amount;
- Create a voucher or ticket (no idempotency key), Redeem and Cancel a
  redemption on a monetary voucher (100.00, then 70.00, then 100.00 again);
- Get a voucher or ticket with an unknown code: "No voucher, ticket or coupon
  has the code …";
- Make an API call (`/v1/hooks/deliveries`, query string in the path);
- Watch redeemed vouchers: creating the webhook registers the subscription,
  a redemption starts the scenario, and deleting the webhook in Make removes
  the subscription in Retiva (the delivery log then shows no
  `subscription_uuid`);
- deliveries sent by hand to the webhook address with a wrong
  `X-Retiva-Token`, and with none, are dropped: the stored token is readable
  as `data.token`.

Run the same day for Make's review, in the scenarios the review form names:

- one scenario chains every action and search, mapping the created code and
  the found order number from step to step: Search orders, Create (monetary
  voucher and a ticket), Redeem (partial, check-in, full), Cancel a
  redemption, Get a voucher or ticket, Get an order, Search customers, Claim
  a coupon for a customer (with the coupon offer dropdown), Make an API call;
- a second scenario fails on purpose with the unknown-code message;
- ten instant triggers each started their own scenario: redeemed, fully
  redeemed, cancelled redemptions, checked-in tickets, claimed coupons,
  vouchers issued by staff, new loyalty members, loyalty stamps, completed
  loyalty cards, loyalty rewards.

Not run yet:

- Watch paid orders: it needs a real payment on the storefront. Issuing by
  hand as "paid outside the system" fires neither `order.created` nor
  `order.paid`;
- cursor pagination of any dropdown (the test team has too few records);
- Create with an idempotency key (that a header whose value is `undefined` is
  left out);
- Redeem on an experience voucher.

Watch vouchers issued by staff reacts only to a voucher or ticket issued by
hand in the dashboard: `POST /v1/entitlements/issue`, and so the Create
module, does not emit `entitlement.issued`.

The API has no endpoint that lists webhook subscriptions, so a `GET
/v1/hooks` through Make an API call falls through to the storefront routes
and answers with a 404 naming an internal model.

## Deploying

The app lives in Make as `retiva-rfhzp1` (zone `eu1`, published by invite link, in review for the public catalogue since 17 December 2026). Deploy with

```bash
node make/scripts/deploy.mjs
```

The script walks `makecomapp.json` and creates or updates every component
through Make's API (about 200 calls, paced for the Core plan's 60 a minute),
then reads each module back and fails if a connection or webhook link did
not stick. `--dry-run` prints the requests and sends nothing. It reads the
API token from `.secrets/apikey` at the repository root; the token needs the
`sdk-apps:read` and `sdk-apps:write` scopes, and Make issues tokens only to
organisations on a paid plan. Make names connections and webhooks itself;
those names are kept in `origins[0].idMapping`.

Why a script: the Make CLI (`@makehq/cli`) has no bulk deploy and cannot
link a trigger module to its webhook, and the VS Code extension that read
this layout is deprecated. Three things Make only says at deploy time:
groups are accepted only after the modules they name exist, the module list
endpoint leaves `webhook` out (read modules one by one), and a function's
code file must start with `function name(`, with no comment above it.

The icon is not part of the deploy: `assets/retiva-icon-512.png` (white on
transparent, shown on the app's theme colour) goes up with a `PUT` of the
PNG to `/v2/sdk/apps/retiva-rfhzp1/1/icon`. Make refuses a review request
for an app without one.

Publishing generates an invite link and cannot be undone. Make's review for
the public catalogue additionally asks for test scenarios that exercise every
module, one that produces an error, and search runs that show pagination.
