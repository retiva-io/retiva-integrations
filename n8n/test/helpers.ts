import { createHmac } from 'crypto';
import type { IDataObject } from 'n8n-workflow';

export const BASE_URL = 'https://retiva.test/api/v1';

type Responder = (request: IDataObject) => unknown;

export function apiError(status: number, error?: IDataObject): Error {
	return Object.assign(new Error(`Request failed with status code ${status}`), {
		httpCode: String(status),
		response: { status, data: error ? { error } : undefined },
	});
}

/**
 * A stand-in for the object n8n binds a node's functions to: parameters come
 * from the map, and every API request goes to `respond`.
 */
export function fakeContext(
	options: {
		parameters?: IDataObject;
		items?: IDataObject[];
		respond?: Responder;
		staticData?: IDataObject;
		continueOnFail?: boolean;
		executionId?: string;
		runIndex?: number;
		webhookUrl?: string;
	} = {},
) {
	const requests: IDataObject[] = [];
	const staticData = options.staticData ?? {};
	const parameters = options.parameters ?? {};

	// What n8n does with `extractValue`: a resource locator gives up its value.
	const read = (name: string, extract?: { extractValue?: boolean }) => {
		const value = parameters[name];

		return extract?.extractValue && value && typeof value === 'object' && '__rl' in value
			? (value as IDataObject).value
			: value;
	};

	const context = {
		requests,
		staticData,
		getCredentials: async () => ({ apiKey: 'rk_live_test', baseUrl: `${BASE_URL}/` }),
		getNode: () => ({ id: 'node-1', name: 'Retiva', type: 'n8n-nodes-retiva.retiva' }),
		getInputData: () => (options.items ?? [{}]).map((json) => ({ json })),
		getNodeParameter: (
			name: string,
			_itemIndex?: unknown,
			fallback?: unknown,
			extract?: { extractValue?: boolean },
		) => (name in parameters ? read(name, extract) : fallback),
		getCurrentNodeParameter: (name: string, extract?: { extractValue?: boolean }) =>
			read(name, extract),
		continueOnFail: () => options.continueOnFail ?? false,
		getExecutionId: () => options.executionId as string,
		evaluateExpression: () => options.runIndex ?? 0,
		getWorkflowStaticData: () => staticData,
		getNodeWebhookUrl: () => options.webhookUrl ?? 'https://n8n.test/webhook/abc/webhook',
		helpers: {
			httpRequestWithAuthentication: async (credential: string, request: IDataObject) => {
				requests.push({ credential, ...request });

				return options.respond ? options.respond(request) : {};
			},
			returnJsonArray: (data: IDataObject | IDataObject[]) =>
				(Array.isArray(data) ? data : [data]).map((json) => ({ json })),
			constructExecutionMetaData: (
				data: Array<{ json: IDataObject }>,
				meta: { itemData: { item: number } },
			) => data.map((item) => ({ ...item, pairedItem: meta.itemData })),
		},
	};

	return context;
}

export function sign(body: string, secret: string): string {
	return createHmac('sha256', secret).update(body).digest('hex');
}

export const path = (request: IDataObject): string => String(request.url).replace(BASE_URL, '');
