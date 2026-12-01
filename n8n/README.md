# n8n-nodes-retiva

[Retiva](https://retiva.io) for [n8n](https://n8n.io): start workflows when a
voucher is sold or redeemed, a ticket is checked in, a loyalty stamp lands or
a coupon is claimed, and issue, redeem and look up vouchers from a workflow.

This is an n8n community node. Install it from **Settings → Community nodes**
with the package name `n8n-nodes-retiva`
([how community nodes are installed](https://docs.n8n.io/integrations/community-nodes/installation/)).

## Credentials

Create an API key in Retiva under **Settings → API keys** and paste it into a
**Retiva API** credential. Give the key the permissions the workflow uses:
"Webhooks" for the trigger together with the read permission of what the
chosen events deliver (orders, vouchers and tickets, or loyalty), the read
permission of each resource the workflow reads, and the redeem, issue or claim
permission for the writes. n8n tests the
credential on `GET /me`.

**Base URL** stays at `https://app.retiva.io/api/v1` unless you were given
another Retiva environment to work against.

## Retiva Trigger

Starts the workflow on the events you pick: order created, paid, failed or
expired; voucher issued by staff, redeemed, fully redeemed, redemption
cancelled; ticket checked in; loyalty member enrolled, stamp added, card
completed, reward issued; coupon claimed.

Activating the workflow registers one webhook subscription per event in
Retiva; deactivating it removes them. Every delivery is checked against the
subscription's signing secret and an unsigned one is answered with `401`.

Each item carries `event`, `delivery_id` and `data`. `data` has the shape of
the matching **Get** operation. `delivery_id` stays the same when Retiva
retries a delivery, so a workflow can drop one it has already handled.

## Retiva

| Resource          | Operations                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------ |
| Voucher or Ticket | Find by Code, Get, Get Many, Get Redemptions, Issue, Redeem or Check In, Cancel Redemption |
| Order             | Get, Get Many                                                                              |
| Coupon Offer      | Get, Get Many, Claim for Customer                                                          |
| Customer          | Get, Get Many                                                                              |
| Loyalty Member    | Get, Get Many                                                                              |
| Loyalty Card      | Get, Get Many                                                                              |
| Product           | Get, Get Many                                                                              |
| Store             | Get, Get Many                                                                              |

- **Redeem or Check In** and **Cancel Redemption** take the code people hold.
  The node looks the voucher up and shapes the request by its type: an amount
  for a monetary voucher, uses for an experience voucher, nothing for a
  ticket, a single-use voucher or a coupon.
- **Issue** returns one item per voucher issued.
- The writes are safe to retry: the node sends an idempotency key naming the
  execution, the node, the run and the item, so "Retry on fail" gets the first
  answer back instead of issuing or redeeming twice. Running the whole
  workflow again is a new execution and does the work again; map your own
  **Idempotency Key** (the ID of the record that started the workflow) when
  that must be covered too.
- **Simplify** is on by default: every operation that returns a record gives
  its ten most used fields, with amounts in the main unit (`"70.50"` beside a
  `currency`) and nested records reduced to their ID. Switch it off to get
  everything the API returns, amounts as `{ amount, currency }` in minor units
  included.
- A store, a product, a price option and a coupon offer are picked **From
  List** (type to narrow it) or given **By ID**; map an expression into the
  ID mode. **Price Option** is needed only for a product sold in more than
  one value or variant, and lists the options of the product chosen above.
- Personal data (customers, consents) leaves Retiva for wherever the workflow
  sends it. The merchant decides where it may go.

## Example workflows

**Log every sale in a spreadsheet.** _Retiva Trigger_ on **Order Paid** →
_Google Sheets_ → **Append Row**. Map `data.order_number`, `data.paid_at`,
`data.customer_name` and `data.total.amount` (minor units: divide by 100 in
an expression, `{{ $json.data.total.amount / 100 }}`).

**Thank a guest after their visit.** _Retiva Trigger_ on **Voucher Fully
Redeemed** → _Retiva_ → **Voucher or Ticket: Get** with `data.uuid` and
Simplify off, to read the holder → _Gmail_ → **Send** to `holder.email`.

**Reward a review with a voucher.** Any trigger that carries the reviewer's
address (a form, a webhook, a CRM) → _Retiva_ → **Voucher or Ticket: Issue**:
pick the product from the list, set **Holder Email** to the address and
**Reason** to Gift. Retiva e-mails the voucher; the item carries its `code`.

**Check a voucher from a chat or a till.** A _Webhook_ that receives a code →
_Retiva_ → **Voucher or Ticket: Find by Code** → _Respond to Webhook_ with
`status` and `remaining_value`. No item comes out when nobody holds the code,
so add an _If_ on an empty result.

The API behind the node is documented at
[app.retiva.io/docs/api](https://app.retiva.io/docs/api).

## Development

```bash
npm ci
npm test        # Jest, against a stand-in for n8n's node context
npm run lint    # n8n's community-node rules, strict mode
npm run build
npm run dev     # a local n8n with the node loaded
```

## Releasing

n8n accepts community nodes for verification only when they are published
from GitHub Actions with npm provenance, so nothing is published from a
laptop. Bump `version` in `package.json`, commit, then tag and push:

```bash
git tag n8n-0.1.3
git push origin n8n-0.1.3
```

`.github/workflows/n8n-publish.yml` lints, builds and publishes. It needs npm
Trusted Publishing set up for the package (repository
`retiva-io/retiva-integrations`, workflow `n8n-publish.yml`) or an `NPM_TOKEN`
secret.
