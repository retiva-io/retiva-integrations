# Launch material

What Marketing and support need to present the connectors, and the recipes
to turn into templates once the platforms allow it. Figures and platform rules
were read from the platforms' own pages on 2026-11-13; check them again before
they go to print.

## What to say

Retiva connects to Zapier, Make and n8n. A merchant creates an API key in the
dashboard (**Integrations**, then **Create an API key** on the platform's
card), opens Retiva on the platform and pastes the key. No code.

What each platform says about its own reach, in its own words:

| Platform | Its claim                                            | Where                         |
| -------- | ---------------------------------------------------- | ----------------------------- |
| Zapier   | "9,000+ apps"                                        | zapier.com                    |
| Make     | "3,500+ apps"                                        | make.com/en, /en/integrations |
| n8n      | "500+ native integrations" and "2,000+ integrations" | n8n.io, n8n.io/integrations   |
| IFTTT    | "1,000+ services" (connector not built yet)          | ifttt.com                     |

- Quote a platform's figure as that platform's claim ("Zapier connects
  9,000+ apps"), never as a number of Retiva integrations.
- The pages disagree with themselves in places: Zapier's app directory shows a
  live counter above 10,000 beside the rounded "9,000+", one line on Make's
  homepage still says "3,000+", and n8n's two figures count different things
  (native integrations against its whole directory). Use the rounded claim
  each homepage leads with.
- "Thousands of apps" is safe for Zapier and Make together. Do not add the
  figures up: the same apps are on all of them.

Do not promise yet: a listing in Zapier's App Directory or Make's public
catalogue (both go through the platform's review), n8n Cloud (needs n8n's
verification), IFTTT.

## What a merchant can build

Triggers: an order is paid; a voucher is issued by staff, redeemed, fully
redeemed; a ticket is checked in; a customer joins a loyalty programme; a
stamp lands; a loyalty card is completed; a coupon is claimed.

Actions: issue a voucher or ticket; redeem a voucher or check a ticket in by
its code; cancel a redemption; claim a coupon for a customer; look up a
voucher by code or an order by number.

Personal data and marketing consents leave Retiva for wherever the merchant
sends them. The merchant is the data controller and decides where they may
go; every recipe that touches marketing filters on the consent.

## Recipes

The three recipes merchants ask for. Each becomes a Zap template and a Make
scenario template once the connector is public (see _Templates_ below); until
then they are step-by-step instructions for support and the help centre.

### New buyer with consent to a mailing list

1. Trigger: **Order Paid** (Zapier) / **Watch paid orders** (Make).
2. Filter: continue only if `marketing_email_consent` is true.
3. Action: add or update a subscriber in the mailing tool (Mailchimp,
   MailerLite, Brevo) with `customer_email` and `customer_name`.

The filter is the recipe: without it the merchant mails customers who did not
agree. For members of a loyalty programme use **New Loyalty Member** and for
coupons **Coupon Claimed**, where the consent is
`holder.marketing_email_consent`.

### Paid order to a spreadsheet

1. Trigger: **Order Paid** / **Watch paid orders**.
2. Action: add a row to Google Sheets with `order_number`, `paid_at`,
   `customer_name`, `customer_email` and the total.

Amounts arrive in minor units (`total.amount` is `4000` for 40.00, with
`total.currency` beside it). On Zapier every amount also carries the main
unit as `decimal` (`total.decimal` is `40.00`): map that one. On Make and
n8n divide by 100 in the scenario or in the sheet.

### Redeemed voucher to Slack

1. Trigger: **Voucher Redeemed** / **Watch redeemed vouchers**.
2. Action: send a channel message, for example "Voucher `code` (`name`)
   redeemed at `store.name`, `remaining_value.amount` left".

For tickets use **Ticket Checked In**; for the moment a voucher runs out,
**Voucher Fully Redeemed**.

## Templates

- **Zapier:** Zap templates do not support private integrations; they can be
  made once the integration is published and in beta. Zapier recommends 5 to
  10 to start with and reviews them (typically within two weeks): no code,
  webhook or formatter steps, no hard-coded values, English only. The
  spreadsheet recipe needs its "divide by 100" moved into the sheet to qualify.
- **Make:** scenario templates are made from the published app in the same
  way; to be confirmed when the app is published.
- **n8n:** workflows are shared as JSON; an example workflow belongs in the
  node's README, which n8n's verification asks for.

## Going public, per platform

- **Zapier** ([publishing requirements](https://docs.zapier.com/platform/publish/integration-publishing-requirements)):
  the product must be publicly launched, an admin on the integration needs an
  e-mail on Retiva's domain, Zapier gets a non-expiring test account, and
  every trigger, action and search needs a test Zap that is switched on with
  at least one successful run. The documentation states no minimum number of
  users. After review (about a week) the integration is listed as Beta for 90
  days, then Public.
- **Make:** Publish generates an invite link and cannot be undone. The public
  catalogue needs the review described in `make/README.md`.
- **n8n** ([verification guidelines](https://docs.n8n.io/integrations/creating-nodes/build/reference/verification-guidelines/)):
  published from GitHub Actions with npm provenance (set up), no run-time
  dependencies (none), English only, README with usage and an example
  workflow, `npx @n8n/scan-community-package n8n-nodes-retiva` passing after
  the first publish; submitted through n8n's Creator Portal, reviewed within
  about four weeks.

## Connector links

Fill these in as each connector goes live; the dashboard reads the same
addresses from `ZAPIER_CONNECTOR_URL`, `MAKE_CONNECTOR_URL` and
`N8N_CONNECTOR_URL`, and a card stays on "coming soon" until its address is
set.

| Platform | Link                                                  |
| -------- | ----------------------------------------------------- |
| Zapier   | invite link, from `zapier users:links` after the push |
| Make     | invite link, from Publish                             |
| n8n      | `https://www.npmjs.com/package/n8n-nodes-retiva`      |
