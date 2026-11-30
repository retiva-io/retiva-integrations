import type { INodeProperties } from 'n8n-workflow';

import {
	getManyProperties,
	idProperty,
	locatorProperty,
	programFilter,
	sinceFilter,
	storeFilter,
} from './common';

function readOperations(resource: string, singular: string, plural: string): INodeProperties {
	return {
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [resource] } },
		options: [
			{
				name: 'Get',
				value: 'get',
				description: `Get ${singular}`,
				action: `Get ${singular}`,
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: `Get many ${plural}, newest first`,
				action: `Get many ${plural}`,
			},
		],
		default: 'getAll',
	};
}

export const orderDescription: INodeProperties[] = [
	readOperations('order', 'an order', 'orders'),
	idProperty(
		'order',
		'orderId',
		'Order Number or ID',
		'The order number customers see (such as ORD-RMTYHPY6) or the order ID',
		['get'],
		'e.g. ORD-RMTYHPY6',
	),
	...getManyProperties('order', [
		sinceFilter,
		{
			displayName: 'Status',
			name: 'status',
			type: 'options',
			options: [
				{ name: 'Expired', value: 'expired' },
				{ name: 'Failed', value: 'failed' },
				{ name: 'Paid', value: 'paid' },
				{ name: 'Pending', value: 'pending' },
			],
			default: 'paid',
		},
		storeFilter,
	]),
];

export const customerDescription: INodeProperties[] = [
	readOperations('customer', 'a customer', 'customers'),
	idProperty('customer', 'customerId', 'Customer ID', 'The ID of the customer'),
	...getManyProperties('customer', [
		sinceFilter,
		{
			displayName: 'Email',
			name: 'email',
			type: 'string',
			placeholder: 'e.g. nathan@example.com',
			default: '',
			description: 'Only return the customer with exactly this email address',
		},
		{
			displayName: 'Opted In to Marketing Emails',
			name: 'marketingEmailConsent',
			type: 'boolean',
			default: true,
			description: 'Whether to return only customers who agreed to receive marketing emails',
		},
		storeFilter,
	]),
];

export const loyaltyMemberDescription: INodeProperties[] = [
	readOperations('loyaltyMember', 'a loyalty member', 'loyalty members'),
	idProperty('loyaltyMember', 'loyaltyMemberId', 'Loyalty Member ID', 'The ID of the member'),
	...getManyProperties('loyaltyMember', [
		sinceFilter,
		{
			displayName: 'Email',
			name: 'email',
			type: 'string',
			placeholder: 'e.g. nathan@example.com',
			default: '',
			description: 'Only return members with exactly this email address',
		},
		programFilter,
		{
			displayName: 'Verified Only',
			name: 'verified',
			type: 'boolean',
			default: true,
			description: 'Whether to return only members who confirmed their email address',
		},
	]),
];

export const loyaltyCardDescription: INodeProperties[] = [
	readOperations('loyaltyCard', 'a loyalty card', 'loyalty cards'),
	idProperty('loyaltyCard', 'loyaltyCardId', 'Loyalty Card ID', 'The ID of the card'),
	...getManyProperties('loyaltyCard', [
		sinceFilter,
		programFilter,
		{
			displayName: 'Loyalty Member ID',
			name: 'member',
			type: 'string',
			default: '',
			description: 'Only return the cards of this member',
		},
		{
			displayName: 'Status',
			name: 'status',
			type: 'options',
			options: [
				{ name: 'Active', value: 'active' },
				{ name: 'Completed', value: 'completed' },
				{ name: 'Expired', value: 'expired' },
			],
			default: 'active',
		},
	]),
];

export const productDescription: INodeProperties[] = [
	readOperations('product', 'a product', 'products'),
	locatorProperty('productId', 'Product', 'searchProducts', 'The product to get', {
		resource: ['product'],
		operation: ['get'],
	}),
	...getManyProperties('product', [sinceFilter, storeFilter]),
];

export const storeDescription: INodeProperties[] = [
	readOperations('store', 'a store', 'stores'),
	locatorProperty('storeId', 'Store', 'searchStores', 'The store to get', {
		resource: ['store'],
		operation: ['get'],
	}),
	...getManyProperties('store', [sinceFilter]),
];
