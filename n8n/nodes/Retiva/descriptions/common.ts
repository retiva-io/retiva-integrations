import type { INodeProperties } from 'n8n-workflow';

export const sinceFilter: INodeProperties = {
	displayName: 'Created After',
	name: 'since',
	type: 'dateTime',
	default: '',
	description: 'Only return records created after this moment',
};

export const storeFilter: INodeProperties = {
	displayName: 'Store Name or ID',
	name: 'store',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getStores' },
	default: '',
	description:
		'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
};

export const programFilter: INodeProperties = {
	displayName: 'Loyalty Programme',
	name: 'program',
	type: 'string',
	default: '',
	description: 'The ID or slug of a loyalty programme',
};

/**
 * The record a "Get" operation reads, by the identifier the API takes.
 */
export function idProperty(
	resource: string,
	name: string,
	displayName: string,
	description: string,
	operations: string[] = ['get'],
): INodeProperties {
	return {
		displayName,
		name,
		type: 'string',
		required: true,
		default: '',
		description,
		displayOptions: { show: { resource: [resource], operation: operations } },
	};
}

/**
 * The fields every "Get Many" operation shares: all or a limit, then the
 * filters the endpoint takes.
 */
export function getManyProperties(resource: string, filters: INodeProperties[]): INodeProperties[] {
	const show = { resource: [resource], operation: ['getAll'] };

	return [
		{
			displayName: 'Return All',
			name: 'returnAll',
			type: 'boolean',
			default: false,
			description: 'Whether to return all results or only up to a given limit',
			displayOptions: { show },
		},
		{
			displayName: 'Limit',
			name: 'limit',
			type: 'number',
			typeOptions: { minValue: 1 },
			default: 50,
			description: 'Max number of results to return',
			displayOptions: { show: { ...show, returnAll: [false] } },
		},
		{
			displayName: 'Filters',
			name: 'filters',
			type: 'collection',
			placeholder: 'Add Filter',
			default: {},
			options: filters,
			displayOptions: { show },
		},
	];
}
