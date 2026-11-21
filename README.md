# Retiva integrations

Connectors that put Retiva on automation platforms. Each one is a thin client
of the [Retiva public API](https://app.retiva.io/docs/api) and lives in its own
folder with its own build and release:

| Folder    | Platform | State                                     |
| --------- | -------- | ----------------------------------------- |
| `zapier/` | Zapier   | built, not yet pushed to a Zapier account |
| `n8n/`    | n8n      | built, not yet published to npm           |
| `make/`   | Make     | defined, not yet deployed to Make         |

The recipes, the wording for Marketing and each platform's publishing rules
are in [`docs/launch.md`](docs/launch.md).

The connectors authenticate with a Retiva API key (`rk_live_…`, created under
**Settings → API keys**) and hear events through Retiva's webhooks.

## Zapier

Built with the [Zapier Platform CLI](https://docs.zapier.com/platform/build-cli/overview).

```bash
cd zapier
npm ci
npm test          # Jest, with the API mocked by nock
npm run validate  # the app's structure against Zapier's schema
```

### What it offers

- **Triggers** (instant, REST hooks): Order Paid, Voucher or Ticket Issued by
  Staff, Voucher Redeemed, Voucher Fully Redeemed, Redemption Cancelled, Ticket
  Checked In, New Loyalty Member, Loyalty Stamp Added, Loyalty Card Completed,
  Loyalty Reward Issued, Coupon Claimed.
- **Actions:** Issue Voucher or Ticket, Redeem Voucher or Check in Ticket,
  Cancel Redemption, Claim Coupon for Customer.
- **Searches:** Find Voucher, Ticket or Coupon by Code; Find Order; Find
  Customer by Email (needs the key's "Read customers" permission).

### How it talks to Retiva

- `authentication.js` tests the key on `GET /me` and labels the connection
  with the team's name. A trigger needs the "Webhooks" permission and the read
  permission of what its event delivers; Retiva answers `403` otherwise and
  the Zap shows which permission is missing.
- `lib/hookTrigger.js` builds every trigger: subscribe on `POST /hooks`,
  unsubscribe on `DELETE /hooks/{uuid}`, recent items from
  `GET /hooks/{event}/sample`. Every delivery's `X-Retiva-Signature` is
  verified with the secret the subscription returned; an unsigned delivery
  halts the Zap run.
- The write actions take an optional **Idempotency Key**. A Zap owner maps a
  value unique to the run (the triggering record's id); Retiva then answers a
  retry or a replay with the first result. Zapier gives a step no run id of
  its own, so the integration cannot make one up.
- Redeem and Cancel take the **code** people hold, look the entitlement up and
  shape the request by its type: an amount for a monetary voucher, uses for an
  experience voucher, nothing for a ticket, a single-use voucher or a coupon.

### Pointing a version at staging

API keys are live-only, so staging is the sandbox. The base URL comes from the
`RETIVA_BASE_URL` environment variable of the Zapier version and defaults to
production:

```bash
zapier env:set 1.0.0 RETIVA_BASE_URL=https://<staging-host>/api/v1
```

### Releasing

```bash
zapier login
zapier register "Retiva"   # once
zapier push
zapier users:add someone@example.com 1.0.0   # invite-only testing
```

Before the first push, check against a live Zap: the header name Zapier hands
over the signature under (`lib/signature.js` accepts the plain and the
`Http-`-prefixed form), and that switching a Zap off removes its subscription
in Retiva's delivery log.

## n8n

A community node package, `n8n-nodes-retiva`: a trigger node on Retiva's
webhooks and an action node over the reads and writes of the API. See
[`n8n/README.md`](n8n/README.md), which is also the page npm and n8n show.

```bash
cd n8n
npm ci
npm test
npm run lint
npm run build
```

## Make

The definition of a Make custom app, in the layout of Make's local
development for apps. See [`make/README.md`](make/README.md).

```bash
node make/scripts/check.mjs
```
