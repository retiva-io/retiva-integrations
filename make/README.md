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
  Until then a scenario divides by 100 itself (`{{1.total.amount / 100}}`).
- **Redeem and Cancel run two requests**: a lookup by code, then the write
  shaped by the voucher's type.

## Not yet run against Make

Every code file validates against the JSON schemas of Make's editor
(`integromat/vscode-apps-sdk` 2.9.0) and passes the check above, but the app
has not been deployed. The first deploy should confirm, in this order:

1. the connection, and that a wrong key shows the 401 message;
2. the dropdowns (remote procedures with cursor pagination);
3. Create a voucher or ticket, with and without an idempotency key (that a
   header whose value is `undefined` is left out);
4. Redeem on a monetary voucher, an experience voucher and a ticket (the
   request-level `temp` and the `if(..., undefined)` body fields);
5. Get a voucher or ticket with an unknown code (the `valid` condition and
   its error message);
6. each instant trigger: attach registers the subscription, a delivery starts
   the scenario, deleting the webhook removes the subscription in Retiva;
7. that a delivery with a wrong `X-Retiva-Token` is dropped (send one by hand
   to the webhook address). If it starts the scenario, the stored token is
   not readable as `data.token` and the condition needs the variable Make
   does expose.

## Deploying

The app lives in Make as `retiva-rfhzp1` (zone `eu1`, private). Deploy with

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

Publishing generates an invite link and cannot be undone. Make's review for
the public catalogue additionally asks for test scenarios that exercise every
module, one that produces an error, and search runs that show pagination.
