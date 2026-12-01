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
- **Amounts stay in minor units**, labelled as such (`Amount (minor units:
10000 is 100.00)`). Zapier adds a `decimal` beside each amount and n8n has
  Simplify; here that takes a custom IML function, which Make switches on per
  app through its helpdesk. Ask for it once the app exists, then wrap the
  outputs in one function that adds `decimal` to every `{ amount, currency }`.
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

Make's VS Code extension (Make Apps Editor) reads this layout: put an API
token with the `sdk-apps:read` and `sdk-apps:write` scopes in
`.secrets/apikey` at the repository root, create an empty app in Make, replace `retiva` in
`origins[0].appId` of `makecomapp.json` with the name Make gave the app (and
set the zone in `baseUrl`), then right-click `makecomapp.json` and choose **Deploy to Make**.
Make has since deprecated the extension. Its replacement is the Make CLI
(`npx @makehq/cli sdk-apps …`, with `sdk-modules`, `sdk-rpcs`, `sdk-webhooks`
and `sdk-connections` beside it, same token scopes); a scripted deploy on it
is the follow-up once the app exists, and whether the extension still
deploys has to be tried then.

Publishing generates an invite link and cannot be undone. Make's review for
the public catalogue additionally asks for test scenarios that exercise every
module, one that produces an error, and search runs that show pagination.
