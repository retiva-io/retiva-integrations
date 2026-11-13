import type { INodeProperties } from 'n8n-workflow';

import { getManyProperties, idProperty, sinceFilter, storeFilter } from './common';

const WRITES = ['issue', 'redeem', 'cancelRedemption'];
const BY_CODE = ['lookup', 'redeem', 'cancelRedemption'];
const REDEMPTIONS = ['redeem', 'cancelRedemption'];

export const voucherDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['voucher'] } },
		options: [
			{
				name: 'Cancel Redemption',
				value: 'cancelRedemption',
				description:
					'Give value or uses back to a voucher, or undo a ticket check-in or a coupon use',
				action: 'Cancel a redemption',
			},
			{
				name: 'Find by Code',
				value: 'lookup',
				description: 'Find a voucher, ticket or coupon by the code printed on it',
				action: 'Find a voucher or ticket by code',
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Get a voucher, ticket or coupon by its ID',
				action: 'Get a voucher or ticket',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Get many vouchers, tickets and coupons, newest first',
				action: 'Get many vouchers and tickets',
			},
			{
				name: 'Get Redemptions',
				value: 'getRedemptions',
				description: 'Get the redemption history of a voucher, ticket or coupon',
				action: 'Get the redemptions of a voucher or ticket',
			},
			{
				name: 'Issue',
				value: 'issue',
				description:
					'Issue vouchers or tickets of a product without a purchase, for example as a prize',
				action: 'Issue a voucher or ticket',
			},
			{
				name: 'Redeem or Check In',
				value: 'redeem',
				description: 'Redeem a voucher, check a ticket in or record a coupon use',
				action: 'Redeem a voucher or check in a ticket',
			},
		],
		default: 'lookup',
	},
	idProperty('voucher', 'voucherId', 'Voucher or Ticket ID', 'The ID of the voucher or ticket', [
		'get',
		'getRedemptions',
	]),
	...getManyProperties('voucher', [
		sinceFilter,
		{
			displayName: 'Status',
			name: 'status',
			type: 'options',
			options: [
				{ name: 'Cancelled', value: 'cancelled' },
				{ name: 'Expired', value: 'expired' },
				{ name: 'Issued', value: 'issued' },
				{ name: 'Redeemed', value: 'redeemed' },
			],
			default: 'issued',
		},
		storeFilter,
		{
			displayName: 'Type',
			name: 'type',
			type: 'options',
			options: [
				{ name: 'Coupon', value: 'coupon' },
				{ name: 'Event Ticket', value: 'event_ticket' },
				{ name: 'Experience Voucher', value: 'experience_voucher' },
				{ name: 'Monetary Voucher', value: 'monetary_voucher' },
				{ name: 'Single-Use Voucher', value: 'single_use_voucher' },
			],
			default: 'monetary_voucher',
		},
	]),
	{
		displayName: 'Code',
		name: 'code',
		type: 'string',
		required: true,
		default: '',
		description: 'The code printed on the voucher, ticket or coupon',
		displayOptions: { show: { resource: ['voucher'], operation: BY_CODE } },
	},
	{
		displayName: 'Amount',
		name: 'amount',
		type: 'string',
		default: '',
		placeholder: '30.50',
		description: "Monetary vouchers only: the amount in the voucher's currency",
		displayOptions: { show: { resource: ['voucher'], operation: REDEMPTIONS } },
	},
	{
		displayName: 'Uses',
		name: 'uses',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 1,
		description: 'Experience vouchers only: how many uses',
		displayOptions: { show: { resource: ['voucher'], operation: REDEMPTIONS } },
	},
	{
		displayName: 'Store Name or ID',
		name: 'store',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getStores' },
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
		displayOptions: { show: { resource: ['voucher'], operation: ['issue'] } },
	},
	{
		displayName: 'Product Name or ID',
		name: 'product',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getProducts', loadOptionsDependsOn: ['store'] },
		required: true,
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
		displayOptions: { show: { resource: ['voucher'], operation: ['issue'] } },
	},
	{
		displayName: 'Quantity',
		name: 'quantity',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 100 },
		default: 1,
		description: 'How many to issue. Each one becomes an item of the output.',
		displayOptions: { show: { resource: ['voucher'], operation: ['issue'] } },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['voucher'], operation: ['issue'] } },
		options: [
			{
				displayName: 'Holder Email',
				name: 'holderEmail',
				type: 'string',
				placeholder: 'name@email.com',
				default: '',
				description: 'Retiva sends the voucher to this address',
			},
			{
				displayName: 'Holder Name',
				name: 'holderName',
				type: 'string',
				default: '',
			},
			{
				displayName: 'Note',
				name: 'note',
				type: 'string',
				default: '',
			},
			{
				displayName: 'Price Option ID',
				name: 'priceOptionId',
				type: 'string',
				default: '',
				description:
					'Needed only when the product is sold in more than one value. The IDs are listed with the product.',
			},
			{
				displayName: 'Reason',
				name: 'reason',
				type: 'options',
				options: [
					{ name: 'Complaint', value: 'complaint' },
					{ name: 'Contest', value: 'contest' },
					{ name: 'Gift', value: 'gift' },
					{ name: 'Offline Sale', value: 'offline_sale' },
					{ name: 'Other', value: 'other' },
					{ name: 'Partnership', value: 'partnership' },
					{ name: 'Sponsor', value: 'sponsor' },
				],
				default: 'gift',
			},
		],
	},
	{
		displayName: 'Additional Fields',
		name: 'redemptionFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['voucher'], operation: REDEMPTIONS } },
		options: [
			{
				displayName: 'Location ID',
				name: 'location',
				type: 'string',
				default: '',
				description:
					'The ID of the place the voucher is redeemed at. Needed only when the store has more than one location.',
			},
			{
				displayName: 'Receipt Number',
				name: 'receiptNumber',
				type: 'string',
				default: '',
				description:
					'The fiscal receipt issued for what the guest consumed, when you record one. Used when redeeming only.',
			},
		],
	},
	{
		displayName: 'Idempotency Key',
		name: 'idempotencyKey',
		type: 'string',
		default: '',
		description:
			'Optional. Retiva already answers a retry of this step with the first result. Map a value of your own (such as the ID of the record that started the workflow) to also cover a re-run of the whole workflow. Keys are remembered for 24 hours.',
		displayOptions: { show: { resource: ['voucher'], operation: WRITES } },
	},
];
