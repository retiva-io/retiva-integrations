#!/usr/bin/env node
/**
 * Deploys the app definition in makecomapp.json to Make through its API.
 *
 * The Make CLI has no bulk deploy, so this walks the manifest and creates or
 * updates every component, then reads the modules back and reports any whose
 * connection or webhook link did not stick. It is safe to run again: existing
 * components are updated, not duplicated.
 *
 *   node make/scripts/deploy.mjs            deploy
 *   node make/scripts/deploy.mjs --dry-run  print the requests, send nothing
 *
 * The API token is read from the file named in origins[0].apikeyFile and is
 * never printed. Tokens need the sdk-apps:read and sdk-apps:write scopes and
 * an organisation on a paid plan.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = resolve(root, 'makecomapp.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const origin = manifest.origins[0];
const dryRun = process.argv.includes('--dry-run');

const app = origin.appId;
const version = origin.appVersion;
const apiBase = `${origin.baseUrl.replace(/\/$/, '')}/v2`;

const MODULE_TYPE_IDS = {
    trigger: 1,
    action: 4,
    search: 9,
    instant_trigger: 10,
    responder: 11,
    universal: 12,
};
const MODULE_SECTIONS = {
    communication: 'api',
    staticParams: 'parameters',
    mappableParams: 'expect',
    interface: 'interface',
    samples: 'samples',
    scope: 'scope',
};
const WEBHOOK_SECTIONS = {
    communication: 'api',
    params: 'parameters',
    attach: 'attach',
    detach: 'detach',
    requiredScope: 'scope',
};
const CONNECTION_SECTIONS = { communication: 'api', params: 'parameters' };
const RPC_SECTIONS = { communication: 'api', params: 'parameters' };

let token = null;
if (!dryRun) {
    const tokenPath = resolve(root, origin.apikeyFile);
    if (!existsSync(tokenPath)) {
        console.error(`No API token at ${tokenPath}.`);
        process.exit(1);
    }
    token = readFileSync(tokenPath, 'utf8').trim();
}

let requests = 0;

async function api(method, path, body, contentType = 'application/json') {
    requests += 1;
    if (dryRun && method !== 'GET') {
        console.log(`  ${method} ${path}`);
        return {};
    }
    if (dryRun) {
        return {};
    }
    // The Core plan allows 60 API calls a minute; stay under it and wait out a 429.
    let response;
    for (let attempt = 0; ; attempt += 1) {
        await new Promise((done) => setTimeout(done, 1100));
        response = await fetch(`${apiBase}${path}`, {
            method,
            headers: {
                Authorization: `Token ${token}`,
                ...(body === undefined ? {} : { 'Content-Type': contentType }),
            },
            body:
                body === undefined
                    ? undefined
                    : typeof body === 'string'
                      ? body
                      : JSON.stringify(body),
        });
        if (response.status !== 429 || attempt >= 5) {
            break;
        }
        await new Promise((done) => setTimeout(done, 20000));
    }
    const text = await response.text();
    if (!response.ok) {
        throw new Error(
            `${method} ${path} → ${response.status} ${text.slice(0, 600)}`,
        );
    }
    try {
        return text ? JSON.parse(text) : {};
    } catch {
        return { raw: text };
    }
}

const file = (relative) => readFileSync(resolve(root, relative), 'utf8');

async function putSections(prefix, codeFiles, sections) {
    for (const [key, section] of Object.entries(sections)) {
        if (codeFiles[key]) {
            await api(
                'PUT',
                `${prefix}/${section}`,
                file(codeFiles[key]),
                'application/jsonc',
            );
        }
    }
}

function remoteName(kind, local) {
    return (
        origin.idMapping[kind].find((entry) => entry.local === local)?.remote ??
        null
    );
}

function remember(kind, local, remote) {
    origin.idMapping[kind] = origin.idMapping[kind].filter(
        (entry) => entry.local !== local,
    );
    origin.idMapping[kind].push({ local, remote });
    if (!dryRun) {
        writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 4)}\n`);
    }
}

const component = manifest.components;

console.log(
    `${dryRun ? 'Dry run for' : 'Deploying'} ${app} v${version} at ${apiBase}`,
);

// App-level sections.
await api(
    'PUT',
    `/sdk/apps/${app}/${version}/base`,
    file(manifest.generalCodeFiles.base),
    'application/jsonc',
);
if (manifest.generalCodeFiles.readme) {
    await api(
        'PUT',
        `/sdk/apps/${app}/${version}/readme`,
        file(manifest.generalCodeFiles.readme),
        'text/markdown',
    );
}
console.log('App sections set');

// Connections: Make names them itself, so the name is kept in idMapping.
for (const [local, connection] of Object.entries(component.connection)) {
    let remote = remoteName('connection', local);
    if (!remote) {
        const created = await api('POST', `/sdk/apps/${app}/connections`, {
            type: connection.connectionType,
            label: connection.label,
        });
        remote = created.appConnection?.name ?? (dryRun ? `<${local}>` : null);
        if (!remote) {
            throw new Error(
                `Make returned no name for connection ${local}: ${JSON.stringify(created)}`,
            );
        }
        remember('connection', local, remote);
    } else {
        await api('PATCH', `/sdk/apps/connections/${remote}`, {
            label: connection.label,
        });
    }
    await putSections(
        `/sdk/apps/connections/${remote}`,
        connection.codeFiles,
        CONNECTION_SECTIONS,
    );
    console.log(`Connection ${local} → ${remote}`);
}

// Webhooks: named by Make as well.
for (const [local, webhook] of Object.entries(component.webhook)) {
    let remote = remoteName('webhook', local);
    const connection = webhook.connection
        ? remoteName('connection', webhook.connection)
        : null;
    if (!remote) {
        const created = await api('POST', `/sdk/apps/${app}/webhooks`, {
            type: webhook.webhookType,
            label: webhook.label,
            connection,
        });
        remote = created.appWebhook?.name ?? (dryRun ? `<${local}>` : null);
        if (!remote) {
            throw new Error(
                `Make returned no name for webhook ${local}: ${JSON.stringify(created)}`,
            );
        }
        remember('webhook', local, remote);
    } else {
        await api('PATCH', `/sdk/apps/webhooks/${remote}`, {
            label: webhook.label,
            connection,
        });
    }
    await putSections(
        `/sdk/apps/webhooks/${remote}`,
        webhook.codeFiles,
        WEBHOOK_SECTIONS,
    );
    console.log(`Webhook ${local} → ${remote}`);
}

// Remote procedures keep the name we give them.
const existingRpcs = new Set(
    ((await api('GET', `/sdk/apps/${app}/${version}/rpcs`)).appRpcs ?? []).map(
        (rpc) => rpc.name,
    ),
);
for (const [name, rpc] of Object.entries(component.rpc)) {
    const connection = rpc.connection
        ? remoteName('connection', rpc.connection)
        : null;
    if (!existingRpcs.has(name)) {
        await api('POST', `/sdk/apps/${app}/${version}/rpcs`, {
            name,
            label: rpc.label,
            connection,
        });
    }
    await api('PATCH', `/sdk/apps/${app}/${version}/rpcs/${name}`, {
        label: rpc.label,
        connection,
    });
    await putSections(
        `/sdk/apps/${app}/${version}/rpcs/${name}`,
        rpc.codeFiles,
        RPC_SECTIONS,
    );
    console.log(`RPC ${name}`);
}

// Custom IML functions.
const existingFunctions = new Set(
    (
        (await api('GET', `/sdk/apps/${app}/${version}/functions`))
            .appFunctions ?? []
    ).map((fn) => fn.name),
);
for (const [name, fn] of Object.entries(component.function ?? {})) {
    if (!existingFunctions.has(name)) {
        await api('POST', `/sdk/apps/${app}/${version}/functions`, { name });
    }
    await api(
        'PUT',
        `/sdk/apps/${app}/${version}/functions/${name}/code`,
        file(fn.codeFiles.code),
        'application/javascript',
    );
    if (fn.codeFiles.test) {
        await api(
            'PUT',
            `/sdk/apps/${app}/${version}/functions/${name}/test`,
            file(fn.codeFiles.test),
            'application/javascript',
        );
    }
    console.log(`Function ${name}`);
}

// Modules keep their names too.
const existingModules = new Set(
    (
        (await api('GET', `/sdk/apps/${app}/${version}/modules`)).appModules ??
        []
    ).map((module) => module.name),
);
const expectedLinks = {};
for (const [name, module] of Object.entries(component.module)) {
    const connection = module.connection
        ? remoteName('connection', module.connection)
        : null;
    const webhook = module.webhook
        ? remoteName('webhook', module.webhook)
        : null;
    const typeId = MODULE_TYPE_IDS[module.moduleType];
    if (!typeId) {
        throw new Error(`Unknown module type ${module.moduleType} on ${name}`);
    }
    const attributes = {
        label: module.label,
        description: module.description,
        connection,
        webhook,
        crud: module.actionCrud ?? null,
    };
    if (!existingModules.has(name)) {
        await api('POST', `/sdk/apps/${app}/${version}/modules`, {
            name,
            typeId,
            moduleInitMode: 'blank',
            ...attributes,
        });
    }
    await api(
        'PATCH',
        `/sdk/apps/${app}/${version}/modules/${name}`,
        attributes,
    );
    await putSections(
        `/sdk/apps/${app}/${version}/modules/${name}`,
        module.codeFiles,
        MODULE_SECTIONS,
    );
    expectedLinks[name] = { connection, webhook, typeId };
    console.log(`Module ${name}`);
}

// Groups name modules, so Make accepts them only once the modules exist.
if (manifest.generalCodeFiles.groups) {
    await api(
        'PUT',
        `/sdk/apps/${app}/${version}/groups`,
        file(manifest.generalCodeFiles.groups),
        'application/jsonc',
    );
}

if (dryRun) {
    console.log(`Dry run finished: ${requests} requests would be sent.`);
    process.exit(0);
}

// Read back: the create and update bodies are wider than Make documents, so
// trust what the API returns, not what was sent.
// The list endpoint leaves the webhook out, so each module is read on its own.
const deployed = [];
const problems = [];
for (const [name, expected] of Object.entries(expectedLinks)) {
    const actual = (
        await api('GET', `/sdk/apps/${app}/${version}/modules/${name}`)
    ).appModule;
    if (!actual) {
        problems.push(`${name}: missing after deploy`);
        continue;
    }
    deployed.push(actual);
    if ((actual.description ?? null) !== component.module[name].description) {
        problems.push(`${name}: description differs`);
    }
    for (const key of ['connection', 'webhook', 'typeId']) {
        if ((actual[key] ?? null) !== (expected[key] ?? null)) {
            problems.push(
                `${name}: ${key} is ${JSON.stringify(actual[key] ?? null)}, expected ${JSON.stringify(expected[key])}`,
            );
        }
    }
}

console.log(
    `Deployed with ${requests} requests: ${deployed.length} modules on Make.`,
);
if (problems.length > 0) {
    console.error(`Links that did not stick:\n  ${problems.join('\n  ')}`);
    process.exit(2);
}
console.log('Every module has its connection and webhook.');
