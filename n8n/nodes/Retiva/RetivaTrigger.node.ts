import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';

import { isAuthenticDelivery, retivaApiRequest } from './GenericFunctions';

interface Subscription {
	uuid: string;
	event: string;
	secret: string;
}

function storedSubscriptions(staticData: IDataObject): Subscription[] {
	return (staticData.subscriptions as Subscription[] | undefined) ?? [];
}

/**
 * Remove subscriptions in Retiva. One that is already gone (removed there, or
 * the key now belongs to another team) is the state that was asked for.
 */
async function unsubscribe(this: IHookFunctions, subscriptions: Subscription[]): Promise<void> {
	for (const subscription of subscriptions) {
		await retivaApiRequest.call(
			this,
			'DELETE',
			`/hooks/${subscription.uuid}`,
			undefined,
			undefined,
			undefined,
			[404],
		);
	}
}

export class RetivaTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Retiva Trigger',
		name: 'retivaTrigger',
		icon: { light: 'file:retiva.svg', dark: 'file:retiva.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description: 'Starts the workflow when something happens in Retiva',
		defaults: {
			name: 'Retiva Trigger',
		},
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'retivaApi',
				required: true,
			},
		],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				default: [],
				description:
					'The events to start the workflow on. The API key needs the "Webhooks" permission.',
				options: [
					{
						name: 'Coupon Claimed',
						value: 'coupon.claimed',
						description: 'A customer claimed a coupon and confirmed their email address',
					},
					{
						name: 'Loyalty Card Completed',
						value: 'loyalty.card_completed',
						description: 'A loyalty card collected its last stamp',
					},
					{
						name: 'Loyalty Member Enrolled',
						value: 'loyalty.member_enrolled',
						description: 'A customer joined a loyalty programme and confirmed their email address',
					},
					{
						name: 'Loyalty Reward Issued',
						value: 'loyalty.reward_issued',
						description: 'A loyalty card earned its reward voucher',
					},
					{
						name: 'Loyalty Stamp Added',
						value: 'loyalty.stamp_added',
						description: 'A stamp landed on a loyalty card',
					},
					{
						name: 'Order Created',
						value: 'order.created',
						description: 'A customer started a checkout; the order is not paid yet',
					},
					{
						name: 'Order Expired',
						value: 'order.expired',
						description: 'An unpaid order lapsed',
					},
					{
						name: 'Order Paid',
						value: 'order.paid',
						description: 'A customer paid for an order in one of your stores',
					},
					{
						name: 'Order Payment Failed',
						value: 'order.failed',
						description: 'The payment for an order failed',
					},
					{
						name: 'Redemption Cancelled',
						value: 'entitlement.redemption_cancelled',
						description: 'A redemption or a ticket check-in was undone',
					},
					{
						name: 'Ticket Checked In',
						value: 'ticket.checked_in',
						description: 'A ticket was checked in at the gate',
					},
					{
						name: 'Voucher Fully Redeemed',
						value: 'entitlement.fully_redeemed',
						description: 'A voucher has nothing left: its whole value or every use is spent',
					},
					{
						name: 'Voucher or Ticket Issued by Staff',
						value: 'entitlement.issued',
						description:
							'A staff member issued a voucher or ticket free of charge. Sales arrive as Order Paid, counter sales included.',
					},
					{
						name: 'Voucher Redeemed',
						value: 'entitlement.redeemed',
						description:
							'A voucher or coupon was redeemed: every redemption, the last one included',
					},
				],
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				const subscriptions = storedSubscriptions(staticData);
				const events = this.getNodeParameter('events', []) as string[];

				// Retiva has no endpoint listing subscriptions, so what this
				// node registered is what it remembers. A changed address or
				// event list means the remembered set no longer fits.
				return (
					subscriptions.length > 0 &&
					staticData.targetUrl === this.getNodeWebhookUrl('default') &&
					subscriptions.length === events.length &&
					events.every((event) =>
						subscriptions.some((subscription) => subscription.event === event),
					)
				);
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				const targetUrl = this.getNodeWebhookUrl('default') as string;
				const events = this.getNodeParameter('events', []) as string[];

				await unsubscribe.call(this, storedSubscriptions(staticData));
				delete staticData.subscriptions;

				const created: Subscription[] = [];
				let complete = false;

				try {
					for (const event of events) {
						const response = await retivaApiRequest.call(this, 'POST', '/hooks', {
							event,
							target_url: targetUrl,
						});
						const subscription = response.data as IDataObject;

						// The secret is returned once: every delivery of
						// this subscription is signed with it.
						created.push({
							uuid: subscription.uuid as string,
							event,
							secret: subscription.secret as string,
						});
					}

					complete = true;
				} finally {
					// Half a set would deliver events the workflow no longer
					// knows the secrets of: take back what was registered.
					if (!complete) {
						await unsubscribe.call(this, created);
					}
				}

				staticData.subscriptions = created as unknown as IDataObject[];
				staticData.targetUrl = targetUrl;

				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');

				await unsubscribe.call(this, storedSubscriptions(staticData));

				delete staticData.subscriptions;
				delete staticData.targetUrl;

				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const request = this.getRequestObject() as unknown as {
			rawBody?: Buffer;
			readRawBody?: () => Promise<void>;
		};
		const headers = this.getHeaderData();
		const delivery = this.getBodyData();
		const subscription = storedSubscriptions(this.getWorkflowStaticData('node')).find(
			(candidate) => candidate.event === delivery.event,
		);

		if (request.rawBody === undefined && request.readRawBody) {
			await request.readRawBody();
		}

		if (
			!subscription ||
			!isAuthenticDelivery(
				request.rawBody,
				headers['x-retiva-signature'] as string | undefined,
				subscription.secret,
			)
		) {
			this.getResponseObject().status(401).json({ message: 'The signature does not match.' });

			return { noWebhookResponse: true };
		}

		return {
			workflowData: [
				this.helpers.returnJsonArray({
					event: delivery.event,
					delivery_id: (headers['x-retiva-delivery'] as string | undefined) ?? null,
					data: delivery.data as IDataObject,
				}),
			],
		};
	}
}
