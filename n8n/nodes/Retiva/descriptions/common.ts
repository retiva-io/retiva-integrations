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
	placeholder: 'e.g. coffee-card',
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
	placeholder = 'e.g. 01a1fa8c-395f-713b-9909-42dc46d35cc1',
): INodeProperties {
	return {
		displayName,
		name,
		type: 'string',
		required: true,
		default: '',
		placeholder,
		description,
		displayOptions: { show: { resource: [resource], operation: operations } },
	};
}

/**
 * A record picked from a list or given by its ID.
 */
export function locatorProperty(
	name: string,
	displayName: string,
	searchListMethod: string,
	description: string,
	show: { resource: string[]; operation: string[] },
	required = true,
): INodeProperties {
	return {
		displayName,
		name,
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required,
		description,
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: { searchListMethod, searchable: true },
			},
			{
				displayName: 'By ID',
				name: 'id',
				type: 'string',
				placeholder: 'e.g. 01a1fa8c-395f-713b-9909-42dc46d35cc1',
			},
		],
		displayOptions: { show },
	};
}

/**
 * The switch between the short form of a record and everything the API
 * returns.
 */
export function simplifyProperty(resource: string, operations: string[]): INodeProperties {
	return {
		displayName: 'Simplify',
		name: 'simplify',
		type: 'boolean',
		default: true,
		description: 'Whether to return a simplified version of the response instead of the raw data',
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
		simplifyProperty(resource, ['get', 'getAll']),
	];
}
