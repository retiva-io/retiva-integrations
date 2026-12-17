// Checks the Make app definition for the mistakes Make only reports at
// deploy time or, worse, at run time: a code file that is missing, not
// JSON or not referenced, a module pointing at a connection, webhook or
// remote procedure that does not exist, a group listing a module that is
// gone. Run with `node make/scripts/check.mjs`; no dependencies.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const problem = (message) => problems.push(message);

const read = (path) => {
    try {
        return JSON.parse(readFileSync(join(root, path), 'utf8'));
    } catch (error) {
        problem(`${path}: ${error.message}`);

        return null;
    }
};

const app = read('makecomapp.json');
const { connection, webhook, module, rpc } = app.components;
const referenced = new Set(['makecomapp.json']);
const parsed = new Map();

const ID_PATTERNS = {
    connection: /^[a-zA-Z][0-9a-zA-Z-]{1,33}[0-9a-zA-Z]$/,
    webhook: /^[a-zA-Z][0-9a-zA-Z-]{1,33}[0-9a-zA-Z]$/,
    // Make's own limit for module and remote procedure names is 3 to 48.
    module: /^[a-zA-Z][0-9a-zA-Z]{2,47}$/,
    rpc: /^[a-zA-Z][0-9a-zA-Z]{2,47}$/,
};

const loadCodeFiles = (owner, codeFiles) => {
    for (const [name, path] of Object.entries(codeFiles)) {
        if (path === null) {
            continue;
        }

        referenced.add(path);

        if (!existsSync(join(root, path))) {
            problem(`${owner}: the ${name} file ${path} does not exist`);
        } else if (path.endsWith('.json')) {
            parsed.set(path, read(path));
        }
    }
};

loadCodeFiles('general', app.generalCodeFiles);

for (const [type, components] of Object.entries({
    connection,
    webhook,
    module,
    rpc,
})) {
    for (const [id, component] of Object.entries(components)) {
        const owner = `${type} ${id}`;

        if (!ID_PATTERNS[type].test(id)) {
            problem(`${owner}: the name is not one Make accepts`);
        }

        if (!component.label) {
            problem(`${owner}: no label`);
        }

        for (const key of ['connection', 'altConnection']) {
            if (component[key] && !connection[component[key]]) {
                problem(`${owner}: unknown ${key} "${component[key]}"`);
            }
        }

        loadCodeFiles(owner, component.codeFiles);
    }
}

// Custom IML functions: the file must exist, define the function it is
// registered as, and every `name(` the modules call must be registered.
const functions = app.components.function ?? {};

for (const [id, component] of Object.entries(functions)) {
    loadCodeFiles(`function ${id}`, component.codeFiles);

    const path = join(root, component.codeFiles.code);

    if (
        existsSync(path) &&
        !readFileSync(path, 'utf8').includes(`function ${id}(`)
    ) {
        problem(
            `function ${id}: ${component.codeFiles.code} does not define it`,
        );
    }
}

if (functions.withDecimals) {
    const code = readFileSync(
        join(root, functions.withDecimals.codeFiles.code),
        'utf8',
    );
    const withDecimals = new Function(`${code}; return withDecimals;`)();
    const cases = [
        [{ amount: '10000', currency: 'PLN' }, '100.00'],
        [{ amount: '5', currency: 'GBP' }, '0.05'],
        [{ amount: '-250', currency: 'USD' }, '-2.50'],
        [{ amount: '4000', currency: 'JPY' }, '4000'],
        [{ amount: '1500', currency: 'KWD' }, '1.500'],
    ];

    for (const [money, expected] of cases) {
        const actual = withDecimals({ list: [{ price: money }] }).list[0].price
            .decimal;

        if (actual !== expected) {
            problem(
                `function withDecimals: ${money.amount} ${money.currency} gave ${actual}, expected ${expected}`,
            );
        }
    }

    const untouched = withDecimals({ amount: 3, note: null, tags: ['a'] });

    if (JSON.stringify(untouched) !== '{"amount":3,"note":null,"tags":["a"]}') {
        problem('function withDecimals: changed a value that is not money');
    }
}

for (const [id, component] of Object.entries(webhook)) {
    for (const file of ['attach', 'detach']) {
        if (!component.codeFiles[file]) {
            problem(
                `webhook ${id}: no ${file}, so the subscription would never be ${file}ed`,
            );
        }
    }
}

const triggerWebhooks = new Map();

for (const [id, component] of Object.entries(module)) {
    const owner = `module ${id}`;
    const files = component.codeFiles;

    if (!component.description) {
        problem(`${owner}: no description`);
    }

    if (!files.interface || !files.samples) {
        problem(`${owner}: an interface and samples are required for review`);
    }

    if (component.moduleType === 'instant_trigger') {
        if (!webhook[component.webhook]) {
            problem(`${owner}: unknown webhook "${component.webhook}"`);
        } else if (triggerWebhooks.has(component.webhook)) {
            problem(
                `${owner}: shares webhook "${component.webhook}" with ${triggerWebhooks.get(component.webhook)}`,
            );
        }

        triggerWebhooks.set(component.webhook, id);
    } else if (!component.connection) {
        problem(`${owner}: no connection`);
    }

    const parameters = parsed.get(files.mappableParams) ?? [];

    if (component.moduleType === 'search') {
        const communication = parsed.get(files.communication);

        if (!parameters.some((parameter) => parameter.name === 'limit')) {
            problem(`${owner}: a search module needs a limit parameter`);
        }

        if (!communication?.pagination || !communication?.response?.limit) {
            problem(
                `${owner}: a search module needs pagination and response.limit`,
            );
        }
    }
}

for (const id of Object.keys(webhook)) {
    if (!triggerWebhooks.has(id)) {
        problem(`webhook ${id}: no instant trigger uses it`);
    }
}

// A module that wraps its output in a custom function needs it registered.
for (const [path, content] of parsed) {
    if (
        JSON.stringify(content ?? '').includes('withDecimals(') &&
        !functions.withDecimals
    ) {
        problem(`${path}: calls withDecimals, which is not registered`);
    }
}

// Every `rpc://name` in any parameter must be a remote procedure of the app.
for (const [path, content] of parsed) {
    for (const [, name] of JSON.stringify(content ?? '').matchAll(
        /rpc:\/\/([0-9a-zA-Z]+)/g,
    )) {
        if (!rpc[name]) {
            problem(`${path}: unknown remote procedure "${name}"`);
        }
    }
}

const grouped = (parsed.get(app.generalCodeFiles.groups) ?? []).flatMap(
    (group) => group.modules,
);

for (const id of grouped) {
    if (!module[id]) {
        problem(`groups: unknown module "${id}"`);
    }
}

for (const id of Object.keys(module)) {
    const count = grouped.filter((name) => name === id).length;

    if (count !== 1) {
        problem(`groups: module "${id}" is listed ${count} times`);
    }
}

const walk = (directory) =>
    readdirSync(join(root, directory), { withFileTypes: true }).flatMap(
        (entry) =>
            entry.isDirectory()
                ? walk(join(directory, entry.name))
                : [join(directory, entry.name)],
    );

for (const directory of [
    'general',
    'connections',
    'webhooks',
    'modules',
    'rpcs',
    'functions',
]) {
    for (const path of walk(directory)) {
        if (!referenced.has(path)) {
            problem(
                `${relative('.', path)}: not referenced from makecomapp.json`,
            );
        }
    }
}

if (problems.length > 0) {
    console.error(problems.join('\n'));
    console.error(
        `\n${problems.length} problem(s) in the Make app definition.`,
    );
    process.exit(1);
}

console.log(
    `Make app definition is consistent: ${Object.keys(module).length} modules, ` +
        `${Object.keys(webhook).length} webhooks, ${Object.keys(rpc).length} remote procedures.`,
);
