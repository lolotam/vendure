'use strict';

const DEFAULT_SQLITE_DATABASE = 'data/preview.sqlite';
const DISPOSABLE_POSTGRES_INIT_FLAG = 'ALLOW_DISPOSABLE_POSTGRES_INIT';

const MODES = new Set(['server', 'worker', 'import', 'init', 'seed', 'migrate']);
const REMOTE_FIELDS = ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USERNAME', 'DB_PASSWORD'];

const RESERVED_DATABASES = {
    postgres: new Set(['postgres', 'template0', 'template1']),
    mysql: new Set(['mysql', 'information_schema', 'performance_schema', 'sys']),
};
// Hostnames alone do not prove a database is disposable; init also requires explicit opt-in.
const DISPOSABLE_POSTGRES_HOSTS = new Set(['db', '127.0.0.1', 'localhost', '::1']);
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const PORT = /^\d+$/;

function required(env, name) {
    const value = env[name];
    if (typeof value !== 'string' || value.trim() === '') {
        throw new Error(`Missing ${name}`);
    }
    return value;
}

function remoteField(env, name) {
    const value = required(env, name);
    if (name === 'DB_PASSWORD') return value;
    if (name === 'DB_PORT') return value;
    return value.trim();
}

function parsePort(value) {
    if (!PORT.test(value)) throw new Error('Invalid DB_PORT');
    const port = Number(value);
    if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
        throw new Error('Invalid DB_PORT');
    }
    return port;
}

function parseDatabaseName(type, value) {
    if (!IDENTIFIER.test(value)) throw new Error('Invalid DB_NAME');
    if (RESERVED_DATABASES[type].has(value.toLowerCase())) {
        throw new Error(`Refusing reserved database name: ${value}`);
    }
    return value;
}

function selectType(env) {
    const envType = env.DB_TYPE;
    if (envType === undefined || envType === '') {
        const remote = REMOTE_FIELDS.filter(
            (name) => typeof env[name] === 'string' && env[name].trim() !== '',
        );
        if (remote.length) {
            throw new Error(
                `Ambiguous database settings: ${remote.join(', ')} set without DB_TYPE`,
            );
        }
        return 'sqlite';
    }
    if (typeof envType !== 'string' || !['sqlite', 'postgres', 'mysql'].includes(envType)) {
        throw new Error('Unsupported DB_TYPE');
    }
    return envType;
}

function resolveSqlite(env, mode) {
    const stray = REMOTE_FIELDS.filter(
        (name) => typeof env[name] === 'string' && env[name].trim() !== '',
    );
    if (stray.length) {
        throw new Error(`DB_TYPE=sqlite does not accept ${stray.join(', ')}`);
    }
    return {
        type: 'sqlite',
        database: DEFAULT_SQLITE_DATABASE,
        synchronize: mode === 'init',
    };
}

function resolveRemote(env, type, mode) {
    const host = remoteField(env, 'DB_HOST');
    const port = parsePort(remoteField(env, 'DB_PORT'));
    const database = parseDatabaseName(type, remoteField(env, 'DB_NAME'));
    const username = remoteField(env, 'DB_USERNAME');
    const password = remoteField(env, 'DB_PASSWORD');

    let synchronize = false;
    if (mode === 'init') {
        if (type === 'mysql') {
            throw new Error(
                'MySQL init is prohibited; run versioned migrations and then seed',
            );
        }
        if (env[DISPOSABLE_POSTGRES_INIT_FLAG] !== 'true') {
            throw new Error(
                `PostgreSQL init requires ${DISPOSABLE_POSTGRES_INIT_FLAG}=true for a fresh local Compose database`,
            );
        }
        if (env.NODE_ENV === 'production') {
            throw new Error('Disposable PostgreSQL init is not allowed in production');
        }
        if (!DISPOSABLE_POSTGRES_HOSTS.has(host)) {
            throw new Error(
                'Disposable PostgreSQL init is limited to the local Compose service (db) or loopback host',
            );
        }
        synchronize = true;
    }

    return { type, host, port, database, username, password, synchronize };
}

function resolveDatabase(env, mode = 'server') {
    if (!MODES.has(mode)) throw new Error(`Unknown mode: ${mode}`);
    const type = selectType(env);
    if (mode === 'migrate' && type !== 'mysql') throw new Error('migrate requires DB_TYPE=mysql');
    return type === 'sqlite'
        ? resolveSqlite(env, mode)
        : resolveRemote(env, type, mode);
}

function connectionOptions(settings) {
    if (settings.type === 'sqlite') {
        return {
            type: 'better-sqlite3',
            database: settings.database,
            synchronize: settings.synchronize,
        };
    }
    return {
        type: settings.type,
        host: settings.host,
        port: settings.port,
        username: settings.username,
        password: settings.password,
        database: settings.database,
        synchronize: settings.synchronize,
    };
}

module.exports = {
    resolveDatabase,
    connectionOptions,
    DEFAULT_SQLITE_DATABASE,
    DISPOSABLE_POSTGRES_INIT_FLAG,
};
