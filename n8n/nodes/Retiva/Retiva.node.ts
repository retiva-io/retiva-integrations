import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodeListSearchResult,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { couponOfferDescription } from './descriptions/couponOffer';
import {
	customerDescription,
	loyaltyCardDescription,
	loyaltyMemberDescription,
	orderDescription,
	productDescription,
	storeDescription,
} from './descriptions/read';
import { voucherDescription } from './descriptions/voucher';
import {
	findEntitlementByCode,
	idempotencyHeaders,
	localised,
	redemptionBody,
	requireEntitlementByCode,
	retivaApiRequest,
	retivaApiRequestAllItems,
} from './GenericFunctions';
import { simplify, toDecimal } from './simplify';

/**
 * Where each resource lives in the API, and the parameter its "Get" reads.
 */
const RESOURCES: Record<string, { path: string; idParameter: string }> = {
	couponOffer: { path: '/coupon-offers', idParameter: 'couponOfferId' },
	customer: { path: '/customers', idParameter: 'customerId' },
	loyaltyCard: { path: '/loyalty-cards', idParameter: 'loyaltyCardId' },
	loyaltyMember: { path: '/loyalty-members', idParameter: 'loyaltyMemberId' },
	order: { path: '/orders', idParameter: 'orderId' },
	product: { path: '/products', idParameter: 'productId' },
	store: { path: '/stores', idParameter: 'storeId' },
	voucher: { path: '/entitlements', idParameter: 'voucherId' },
};

/**
 * A "Get Many" filter collection as the query string the API takes. The two
 * boolean filters only ever narrow: switched off, they are left out.
 */
function listQuery(filters: IDataObject): IDataObject {
	const query: IDataObject = {};

	for (const [name, value] of Object.entries(filters)) {
		if (value === '' || value === null || value === undefined || value === false) {
			continue;
		}

		if (name === 'marketingEmailConsent') {
			query.marketing_email_consent = 1;
		} else if (name === 'verified') {
			query.verified = 1;
		} else {
			query[name] = value;
		}
	}

	return query;
}

async function loadOptions(
	this: ILoadOptionsFunctions,
	path: string,
	qs: IDataObject = {},
): Promise<INodePropertyOptions[]> {
	const items = await retivaApiRequestAllItems.call(this, path, qs);

	return items.map((item) => ({
		name: localised(item.name),
		value: item.uuid as string,
	}));
}

/**
 * The records of a list a resource locator offers, narrowed to the ones
 * whose name holds what the user typed.
 */
async function searchList(
	this: ILoadOptionsFunctions,
	path: string,
	filter?: string,
	qs: IDataObject = {},
): Promise<INodeListSearchResult> {
	const options = await loadOptions.call(this, path, qs);
	const needle = (filter ?? '').trim().toLowerCase();

	return {
		results: needle
			? options.filter((option) => option.name.toLowerCase().includes(needle))
			: options,
	};
}

/**
 * A price option as the merchant knows it: the variant's name ("60 min"),
 * or the amount of a monetary option ("100.00 PLN").
 */
function priceOptionName(option: IDataObject): string {
	const amount = (option.value ?? option.price) as { amount: string; currency: string };

	return localised(option.label) || `${toDecimal(amount.amount)} ${amount.currency}`;
}

/**
 * The operations whose answer is a voucher, ticket or coupon, whatever
 * resource they sit under.
 */
const RETURNS_VOUCHER = ['lookup', 'issue', 'redeem', 'cancelRedemption', 'claim'];

export class Retiva implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Retiva',
		name: 'retiva',
		icon: { light: 'file:retiva.svg', dark: 'file:retiva.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Work with vouchers, tickets, orders, coupons, customers and loyalty in Retiva',
		defaults: {
			name: 'Retiva',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'retivaApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Coupon Offer', value: 'couponOffer' },
					{ name: 'Customer', value: 'customer' },
					{ name: 'Loyalty Card', value: 'loyaltyCard' },
					{ name: 'Loyalty Member', value: 'loyaltyMember' },
					{ name: 'Order', value: 'order' },
					{ name: 'Product', value: 'product' },
					{ name: 'Store', value: 'store' },
					{ name: 'Voucher or Ticket', value: 'voucher' },
				],
				default: 'voucher',
			},
			...couponOfferDescription,
			...customerDescription,
			...loyaltyCardDescription,
			...loyaltyMemberDescription,
			...orderDescription,
			...productDescription,
			...storeDescription,
			...voucherDescription,
		],
	};

	methods = {
		loadOptions: {
			async getStores(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return await loadOptions.call(this, '/stores');
			},
		},
		listSearch: {
			async searchStores(
				this: ILoadOptionsFunctions,
				filter?: string,
			): Promise<INodeListSearchResult> {
				return await searchList.call(this, '/stores', filter);
			},

			async searchProducts(
				this: ILoadOptionsFunctions,
				filter?: string,
			): Promise<INodeListSearchResult> {
				// Only "Issue" has a store beside the product; "Get" lists them all.
				const store =
					this.getCurrentNodeParameter('operation') === 'issue'
						? (this.getCurrentNodeParameter('store', { extractValue: true }) as string | undefined)
						: undefined;

				return await searchList.call(this, '/products', filter, store ? { store } : {});
			},

			async searchPriceOptions(
				this: ILoadOptionsFunctions,
				filter?: string,
			): Promise<INodeListSearchResult> {
				const product = this.getCurrentNodeParameter('product', { extractValue: true }) as
					| string
					| undefined;

				// Nothing to list until a product is chosen from the list or by ID.
				if (!product || product.startsWith('=')) {
					return { results: [] };
				}

				const response = await retivaApiRequest.call(
					this,
					'GET',
					`/products/${encodeURIComponent(product.trim())}`,
				);
				const options = ((response.data as IDataObject).price_options ?? []) as IDataObject[];
				const needle = (filter ?? '').trim().toLowerCase();

				return {
					results: options
						.map((option) => ({
							name: priceOptionName(option),
							value: option.uuid as string,
						}))
						.filter((option) => option.name.toLowerCase().includes(needle)),
				};
			},

			async searchCouponOffers(
				this: ILoadOptionsFunctions,
				filter?: string,
			): Promise<INodeListSearchResult> {
				const claiming = this.getCurrentNodeParameter('operation') === 'claim';

				return await searchList.call(
					this,
					'/coupon-offers',
					filter,
					claiming ? { status: 'active' } : {},
				);
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const resource = this.getNodeParameter('resource', 0);
		const operation = this.getNodeParameter('operation', 0);
		const { path, idParameter } = RESOURCES[resource];

		for (let i = 0; i < items.length; i++) {
			try {
				let result: IDataObject | IDataObject[];

				if (operation === 'getAll') {
					const returnAll = this.getNodeParameter('returnAll', i);
					const limit = returnAll ? undefined : this.getNodeParameter('limit', i);
					const filters = this.getNodeParameter('filters', i, {});

					result = await retivaApiRequestAllItems.call(this, path, listQuery(filters), limit);
				} else if (operation === 'get') {
					const id = this.getNodeParameter(idParameter, i, undefined, {
						extractValue: true,
					}) as string;
					const response = await retivaApiRequest.call(
						this,
						'GET',
						`${path}/${encodeURIComponent(id.trim())}`,
					);

					result = response.data as IDataObject;
				} else if (resource === 'voucher' && operation === 'getRedemptions') {
					const id = this.getNodeParameter('voucherId', i) as string;

					result = await retivaApiRequestAllItems.call(
						this,
						`/entitlements/${encodeURIComponent(id.trim())}/redemptions`,
					);
				} else if (resource === 'voucher' && operation === 'lookup') {
					const found = await findEntitlementByCode.call(
						this,
						this.getNodeParameter('code', i) as string,
					);

					result = found ? [found] : [];
				} else if (resource === 'voucher' && operation === 'issue') {
					const additionalFields = this.getNodeParameter('additionalFields', i, {});
					const body: IDataObject = {
						store_product_uuid: this.getNodeParameter('product', i, undefined, {
							extractValue: true,
						}) as string,
						quantity: this.getNodeParameter('quantity', i) as number,
					};

					// Workflows saved before 0.1.3 carry the option as an additional field.
					const priceOption =
						(this.getNodeParameter('priceOption', i, '', { extractValue: true }) as string) ||
						(additionalFields.priceOptionId as string | undefined);

					if (priceOption) {
						body.price_option_uuid = priceOption;
					}

					for (const [field, name] of [
						['holderName', 'holder_name'],
						['holderEmail', 'holder_email'],
						['reason', 'reason'],
						['note', 'note'],
					]) {
						if (additionalFields[field]) {
							body[name] = additionalFields[field];
						}
					}

					const response = await retivaApiRequest.call(
						this,
						'POST',
						'/entitlements/issue',
						body,
						undefined,
						idempotencyHeaders.call(
							this,
							'issue',
							i,
							this.getNodeParameter('idempotencyKey', i, '') as string,
						),
					);

					result = response.data as IDataObject[];
				} else if (
					resource === 'voucher' &&
					(operation === 'redeem' || operation === 'cancelRedemption')
				) {
					const code = this.getNodeParameter('code', i) as string;
					const fields = this.getNodeParameter('redemptionFields', i, {}) as IDataObject;
					const entitlement = await requireEntitlementByCode.call(this, code, i);
					const body = redemptionBody.call(
						this,
						entitlement,
						{
							amount: this.getNodeParameter('amount', i, '') as string,
							uses: this.getNodeParameter('uses', i, 1) as number,
							location: fields.location as string | undefined,
							receiptNumber:
								operation === 'redeem' ? (fields.receiptNumber as string | undefined) : undefined,
						},
						i,
					);

					const response = await retivaApiRequest.call(
						this,
						'POST',
						`/entitlements/${entitlement.uuid}/${operation === 'redeem' ? 'redeem' : 'cancel-redemption'}`,
						body,
						undefined,
						idempotencyHeaders.call(
							this,
							operation,
							i,
							this.getNodeParameter('idempotencyKey', i, '') as string,
						),
					);

					result = response.data as IDataObject;
				} else if (resource === 'couponOffer' && operation === 'claim') {
					const additionalFields = this.getNodeParameter('additionalFields', i, {});
					const body: IDataObject = {
						email: this.getNodeParameter('email', i) as string,
						terms_accepted: this.getNodeParameter('termsAccepted', i) as boolean,
						marketing_email_consent: this.getNodeParameter('marketingEmailConsent', i) as boolean,
					};

					if (additionalFields.firstName) {
						body.first_name = additionalFields.firstName;
					}

					if (additionalFields.locale) {
						body.locale = additionalFields.locale;
					}

					// The API is idempotent on the address by itself: a repeat
					// returns the coupon the customer already holds.
					const response = await retivaApiRequest.call(
						this,
						'POST',
						`/coupon-offers/${encodeURIComponent(
							this.getNodeParameter('offer', i, undefined, { extractValue: true }) as string,
						)}/claims`,
						body,
					);

					result = response.data as IDataObject;
				} else {
					throw new NodeOperationError(
						this.getNode(),
						`The operation "${operation}" is not supported for the resource "${resource}"`,
						{ itemIndex: i },
					);
				}

				if (operation !== 'getRedemptions' && this.getNodeParameter('simplify', i, false)) {
					result = simplify(RETURNS_VOUCHER.includes(operation) ? 'voucher' : resource, result);
				}

				returnData.push(
					...this.helpers.constructExecutionMetaData(this.helpers.returnJsonArray(result), {
						itemData: { item: i },
					}),
				);
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: (error as Error).message },
						pairedItem: { item: i },
					});
				} else {
					// Keeps the message and description of the API error and
					// adds the item it happened on.
					throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
				}
			}
		}

		return [returnData];
	}
}
