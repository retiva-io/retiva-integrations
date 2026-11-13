import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class RetivaApi implements ICredentialType {
	name = 'retivaApi';

	displayName = 'Retiva API';

	icon = {
		light: 'file:../nodes/Retiva/retiva.svg',
		dark: 'file:../nodes/Retiva/retiva.dark.svg',
	} as const;

	documentationUrl = 'https://github.com/retiva-io/retiva-integrations/tree/main/n8n#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			placeholder: 'rk_live_…',
			description:
				'Create one in Retiva under Settings → API keys, with the permissions the workflow needs',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			required: true,
			default: 'https://app.retiva.io/api/v1',
			description: 'Change it only to point the credential at another Retiva environment',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
				Accept: 'application/json',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl.replace(/\\/+$/, "")}}',
			url: '/me',
		},
	};
}
