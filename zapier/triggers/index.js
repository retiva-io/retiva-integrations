'use strict';

const { hookTrigger } = require('../lib/hookTrigger');
const lists = require('./lists');

const order = require('../samples/order.json');
const entitlement = require('../samples/entitlement.json');
const issuedEntitlement = require('../samples/issuedEntitlement.json');
const coupon = require('../samples/coupon.json');
const loyaltyMember = require('../samples/loyaltyMember.json');
const loyaltyCard = require('../samples/loyaltyCard.json');

/**
 * One trigger per Retiva webhook event a merchant builds a Zap on. The key is
 * permanent once a Zap uses it; the event is Retiva's own name for it.
 */
const hooks = [
    hookTrigger({
        key: 'order_paid',
        noun: 'Order',
        label: 'Order Paid',
        description:
            'Triggers when a customer pays for an order in one of your stores.',
        event: 'order.paid',
        sample: order,
    }),
    hookTrigger({
        key: 'voucher_issued',
        noun: 'Voucher',
        label: 'Voucher or Ticket Issued by Staff',
        description:
            'Triggers when a staff member issues a voucher or ticket free of charge: a comp, one or a whole batch. Sales arrive as Order Paid, counter sales included.',
        event: 'entitlement.issued',
        sample: issuedEntitlement,
    }),
    hookTrigger({
        key: 'voucher_redeemed',
        noun: 'Voucher',
        label: 'Voucher Redeemed',
        description:
            'Triggers when a voucher or coupon is redeemed: every redemption, the one that uses it up included. Ticket check-ins arrive as Ticket Checked In.',
        event: 'entitlement.redeemed',
        sample: entitlement,
    }),
    hookTrigger({
        key: 'voucher_fully_redeemed',
        noun: 'Voucher',
        label: 'Voucher Fully Redeemed',
        description:
            'Triggers when a redemption leaves nothing on a voucher: its whole value or every use is spent. The same redemption also triggers Voucher Redeemed.',
        event: 'entitlement.fully_redeemed',
        sample: entitlement,
    }),
    hookTrigger({
        key: 'redemption_cancelled',
        noun: 'Voucher',
        label: 'Redemption Cancelled',
        description:
            'Triggers when a redemption is undone: value or uses go back to a voucher, or a ticket check-in is reversed.',
        event: 'entitlement.redemption_cancelled',
        sample: entitlement,
    }),
    hookTrigger({
        key: 'ticket_checked_in',
        noun: 'Ticket',
        label: 'Ticket Checked In',
        description: 'Triggers when a ticket is checked in at the gate.',
        event: 'ticket.checked_in',
        sample: entitlement,
    }),
    hookTrigger({
        key: 'loyalty_member_enrolled',
        noun: 'Loyalty Member',
        label: 'New Loyalty Member',
        description:
            'Triggers when a customer joins a loyalty programme and confirms their e-mail address.',
        event: 'loyalty.member_enrolled',
        sample: loyaltyMember,
    }),
    hookTrigger({
        key: 'loyalty_stamp_added',
        noun: 'Loyalty Card',
        label: 'Loyalty Stamp Added',
        description: 'Triggers when a stamp lands on a loyalty card.',
        event: 'loyalty.stamp_added',
        sample: loyaltyCard,
    }),
    hookTrigger({
        key: 'loyalty_card_completed',
        noun: 'Loyalty Card',
        label: 'Loyalty Card Completed',
        description: 'Triggers when a loyalty card collects its last stamp.',
        event: 'loyalty.card_completed',
        sample: loyaltyCard,
    }),
    hookTrigger({
        key: 'loyalty_reward_issued',
        noun: 'Reward',
        label: 'Loyalty Reward Issued',
        description:
            'Triggers when a completed loyalty card earns its reward voucher.',
        event: 'loyalty.reward_issued',
        sample: entitlement,
    }),
    hookTrigger({
        key: 'coupon_claimed',
        noun: 'Coupon',
        label: 'Coupon Claimed',
        description:
            'Triggers when a customer claims a coupon and confirms their e-mail address.',
        event: 'coupon.claimed',
        sample: coupon,
    }),
];

module.exports = Object.fromEntries(
    [...hooks, ...lists].map((trigger) => [trigger.key, trigger]),
);
