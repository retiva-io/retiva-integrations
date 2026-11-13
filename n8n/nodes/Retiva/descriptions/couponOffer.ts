import type { INodeProperties } from 'n8n-workflow';

import { getManyProperties, idProperty, sinceFilter, storeFilter } from './common';

export const couponOfferDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['couponOffer'] } },
		options: [
			{
				name: 'Claim for Customer',
				value: 'claim',
				description:
					'Hand a coupon of an offer to a customer whose email address you have already verified',
				action: 'Claim a coupon for a customer',
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Get a coupon offer',
				action: 'Get a coupon offer',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Get many coupon offers, newest first',
				action: 'Get many coupon offers',
			},
		],
		default: 'getAll',
	},
	idProperty(
		'couponOffer',
		'couponOfferId',
		'Coupon Offer ID or Slug',
		'The ID or the slug of the coupon offer',
	),
	...getManyProperties('couponOffer', [
		sinceFilter,
		{
			displayName: 'Status',
			name: 'status',
			type: 'options',
			options: [
				{ name: 'Active', value: 'active' },
				{ name: 'Draft', value: 'draft' },
				{ name: 'Ended', value: 'ended' },
				{ name: 'Paused', value: 'paused' },
			],
			default: 'active',
		},
		storeFilter,
	]),
	{
		displayName: 'Coupon Offer Name or ID',
		name: 'offer',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getCouponOffers' },
		required: true,
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
		displayOptions: { show: { resource: ['couponOffer'], operation: ['claim'] } },
	},
	{
		displayName: 'Customer Email',
		name: 'email',
		type: 'string',
		placeholder: 'name@email.com',
		required: true,
		default: '',
		description:
			'Retiva sends no confirmation email: claim only for an address you have verified. A repeat for the same address returns the coupon the customer already holds.',
		displayOptions: { show: { resource: ['couponOffer'], operation: ['claim'] } },
	},
	{
		displayName: 'Customer Accepted the Terms',
		name: 'termsAccepted',
		type: 'boolean',
		default: false,
		description:
			"Whether the customer accepted the offer's terms where you collected the claim. Retiva refuses the claim otherwise.",
		displayOptions: { show: { resource: ['couponOffer'], operation: ['claim'] } },
	},
	{
		displayName: 'Customer Opted In to Marketing Emails',
		name: 'marketingEmailConsent',
		type: 'boolean',
		default: false,
		description:
			'Whether the customer agreed to receive marketing emails. Pass what they chose; never switch it on for them.',
		displayOptions: { show: { resource: ['couponOffer'], operation: ['claim'] } },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['couponOffer'], operation: ['claim'] } },
		options: [
			{
				displayName: 'First Name',
				name: 'firstName',
				type: 'string',
				default: '',
			},
			{
				displayName: 'Language',
				name: 'locale',
				type: 'options',
				options: [
					{ name: 'English', value: 'en' },
					{ name: 'Polish', value: 'pl' },
				],
				default: 'en',
				description: "The language of the coupon. The store's main language when not set.",
			},
		],
	},
];
