const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
    resolveDatabase,
    connectionOptions,
    DEFAULT_SQLITE_DATABASE,
    DISPOSABLE_POSTGRES_INIT_FLAG,
} = require('./database');

// Dummy values only. The real store/.env is never loaded by these tests.
const previewEnv = {
    POSTGRES_PASSWORD: 'dummy-postgres-secret',
    ADMIN_PASSWORD: 'dummy-admin-secret',
    COOKIE_SECRET: 'dummy-cookie-secret',
};
const postgresEnv = {
    ...previewEnv,
    DB_TYPE: 'postgres',
    DB_HOST: 'db',
    DB_PORT: '5432',
    DB_NAME: 'store',
    DB_USERNAME: 'store',
    DB_PASSWORD: 'dummy-db-secret',
};
const mysqlEnv = {
    ...previewEnv,
    DB_TYPE: 'mysql',
    DB_HOST: 'mysql.internal',
    DB_PORT: '3306',
    DB_NAME: 'xsellpoint_vendure',
    DB_USERNAME: 'store_runtime',
    DB_PASSWORD: 'dummy-db-secret',
};
const nonSyncModes = ['server', 'worker', 'import', 'seed'];

test('existing preview env without DB_TYPE selects local SQLite and is ignored by remote drivers', () => {
    const settings = resolveDatabase(previewEnv, 'server');
    assert.equal(settings.type, 'sqlite');
    assert.equal(settings.database, DEFAULT_SQLITE_DATABASE);
    assert.equal(settings.synchronize, false);
    for (const mode of nonSyncModes) {
        const options = connectionOptions(resolveDatabase(previewEnv, mode));
        assert.deepEqual(options, {
            type: 'better-sqlite3',
            database: DEFAULT_SQLITE_DATABASE,
            synchronize: false,
        });
    }
});

test('explicit SQLite accepts empty remote settings but rejects remote fields', () => {
    const settings = resolveDatabase(
        {
            ...previewEnv,
            DB_TYPE: 'sqlite',
            DB_HOST: '',
            DB_PORT: '',
            DB_NAME: '',
            DB_USERNAME: '',
            DB_PASSWORD: '',
        },
        'server',
    );
    assert.equal(settings.type, 'sqlite');
    for (const field of [
        'DB_HOST',
        'DB_PORT',
        'DB_NAME',
        'DB_USERNAME',
        'DB_PASSWORD',
    ]) {
        assert.throws(
            () =>
                resolveDatabase(
                    { ...previewEnv, DB_TYPE: 'sqlite', [field]: 'set' },
                    'server',
                ),
            new RegExp(field),
        );
    }
});

test('explicit PostgreSQL settings select postgres with validated fields', () => {
    const settings = resolveDatabase(postgresEnv, 'server');
    assert.deepEqual(settings, {
        type: 'postgres',
        host: 'db',
        port: 5432,
        database: 'store',
        username: 'store',
        password: 'dummy-db-secret',
        synchronize: false,
    });
    assert.deepEqual(connectionOptions(settings), {
        type: 'postgres',
        host: 'db',
        port: 5432,
        username: 'store',
        password: 'dummy-db-secret',
        database: 'store',
        synchronize: false,
    });
});

test('explicit MySQL settings select mysql with validated fields', () => {
    const settings = resolveDatabase(mysqlEnv, 'server');
    assert.deepEqual(settings, {
        type: 'mysql',
        host: 'mysql.internal',
        port: 3306,
        database: 'xsellpoint_vendure',
        username: 'store_runtime',
        password: 'dummy-db-secret',
        synchronize: false,
    });
    assert.deepEqual(connectionOptions(settings), {
        type: 'mysql',
        host: 'mysql.internal',
        port: 3306,
        username: 'store_runtime',
        password: 'dummy-db-secret',
        database: 'xsellpoint_vendure',
        synchronize: false,
    });
});

test('unknown database types fail closed', () => {
    for (const type of [
        'postgresql',
        'mariadb',
        'sqlite3',
        'memory',
        'postgresql://db/store',
    ]) {
        assert.throws(
            () => resolveDatabase({ ...previewEnv, DB_TYPE: type }, 'server'),
            /DB_TYPE/,
        );
    }
});

test('remote-looking settings without DB_TYPE are rejected as ambiguous', () => {
    for (const field of [
        'DB_HOST',
        'DB_PORT',
        'DB_NAME',
        'DB_USERNAME',
        'DB_PASSWORD',
    ]) {
        assert.throws(
            () =>
                resolveDatabase(
                    { ...previewEnv, [field]: 'set' },
                    'server',
                ),
            /DB_TYPE/,
        );
    }
    assert.throws(
        () =>
            resolveDatabase(
                { ...previewEnv, DB_TYPE: '', DB_HOST: 'db' },
                'server',
            ),
        /DB_TYPE/,
    );
});

for (const [type, base] of [
    ['postgres', postgresEnv],
    ['mysql', mysqlEnv],
]) {
    for (const field of [
        'DB_HOST',
        'DB_PORT',
        'DB_NAME',
        'DB_USERNAME',
        'DB_PASSWORD',
    ]) {
        test(`${type} requires ${field}`, () => {
            assert.throws(
                () =>
                    resolveDatabase(
                        { ...base, [field]: undefined },
                        'server',
                    ),
                new RegExp(field),
            );
            assert.throws(
                () =>
                    resolveDatabase({ ...base, [field]: '   ' }, 'server'),
                new RegExp(field),
            );
        });
    }

    test(`${type} validates DB_PORT`, () => {
        for (const port of ['', 'abc', '0', '65536', '3306.5', '-1', ' 3306 ']) {
            assert.throws(
                () => resolveDatabase({ ...base, DB_PORT: port }, 'server'),
                /DB_PORT/,
            );
        }
    });
}

test('PostgreSQL rejects reserved databases', () => {
    for (const database of ['postgres', 'template0', 'template1', 'POSTGRES']) {
        assert.throws(
            () =>
                resolveDatabase(
                    { ...postgresEnv, DB_NAME: database },
                    'server',
                ),
            /reserved/i,
        );
    }
});

test('MySQL rejects reserved system schemas and unsafe names', () => {
    for (const database of [
        'mysql',
        'MySQL',
        'information_schema',
        'performance_schema',
        'sys',
        'SYS',
    ]) {
        assert.throws(
            () => resolveDatabase({ ...mysqlEnv, DB_NAME: database }, 'server'),
            /reserved/i,
        );
    }
    for (const database of ['store;drop', 'store name', '../store']) {
        assert.throws(
            () => resolveDatabase({ ...mysqlEnv, DB_NAME: database }, 'server'),
            /DB_NAME/,
        );
    }
});

test('seed and runtime modes never enable synchronization for any driver', () => {
    const envs = [
        previewEnv,
        { ...previewEnv, DB_TYPE: 'sqlite' },
        postgresEnv,
        mysqlEnv,
        {
            ...postgresEnv,
            [DISPOSABLE_POSTGRES_INIT_FLAG]: 'true',
        },
    ];
    for (const env of envs) {
        for (const mode of nonSyncModes) {
            const settings = resolveDatabase(env, mode);
            assert.equal(settings.synchronize, false, `${settings.type} ${mode}`);
            assert.equal(
                connectionOptions(settings).synchronize,
                false,
                `${settings.type} ${mode}`,
            );
        }
    }
});

test('fresh local SQLite init enables synchronization', () => {
    const settings = resolveDatabase(previewEnv, 'init');
    assert.equal(settings.type, 'sqlite');
    assert.equal(settings.synchronize, true);
    assert.equal(connectionOptions(settings).synchronize, true);
});

test('MySQL init stays prohibited even when migrations are available', () => {
    assert.throws(
        () => resolveDatabase(mysqlEnv, 'init'),
        /migrations/i,
    );
    assert.throws(
        () =>
            resolveDatabase(
                { ...mysqlEnv, [DISPOSABLE_POSTGRES_INIT_FLAG]: 'true' },
                'init',
            ),
        /migrations/i,
    );
});

test('PostgreSQL init requires explicit disposable opt-in and a local host', () => {
    assert.throws(
        () => resolveDatabase(postgresEnv, 'init'),
        /ALLOW_DISPOSABLE_POSTGRES_INIT/,
    );
    for (const value of ['false', '1', 'yes', 'TRUE ']) {
        assert.throws(
            () =>
                resolveDatabase(
                    { ...postgresEnv, [DISPOSABLE_POSTGRES_INIT_FLAG]: value },
                    'init',
                ),
            /ALLOW_DISPOSABLE_POSTGRES_INIT/,
        );
    }
    for (const host of ['db', '127.0.0.1', 'localhost', '::1']) {
        const settings = resolveDatabase(
            {
                ...postgresEnv,
                DB_HOST: host,
                [DISPOSABLE_POSTGRES_INIT_FLAG]: 'true',
            },
            'init',
        );
        assert.equal(settings.type, 'postgres');
        assert.equal(settings.synchronize, true);
        assert.equal(connectionOptions(settings).synchronize, true);
    }
    for (const host of [
        'mysql.internal',
        'staging-database.example.test',
        '10.0.0.5',
        'db.example.com',
        '127.0.0.1.evil.test',
    ]) {
        assert.throws(
            () =>
                resolveDatabase(
                    {
                        ...postgresEnv,
                        DB_HOST: host,
                        [DISPOSABLE_POSTGRES_INIT_FLAG]: 'true',
                    },
                    'init',
                ),
            /local|loopback|Compose/i,
        );
    }
});

test('disposable PostgreSQL init is rejected in production', () => {
    assert.throws(
        () =>
            resolveDatabase(
                {
                    ...postgresEnv,
                    NODE_ENV: 'production',
                    [DISPOSABLE_POSTGRES_INIT_FLAG]: 'true',
                },
                'init',
            ),
        /production/i,
    );
});

test('migrations are explicit, MySQL-only, and never enable synchronization', () => {
    assert.equal(resolveDatabase(mysqlEnv, 'migrate').synchronize, false);
    assert.throws(() => resolveDatabase(previewEnv, 'migrate'), /DB_TYPE=mysql/);
    assert.throws(() => resolveDatabase(postgresEnv, 'migrate'), /DB_TYPE=mysql/);
});

test('unknown modes fail closed', () => {
    assert.throws(() => resolveDatabase(previewEnv, 'unknown'), /mode/i);
});
