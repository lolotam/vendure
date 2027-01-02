const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { copyFileSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createConfig } = require('./index');

const runtime = {
    DB_TYPE: 'mysql', DB_HOST: 'fixture-db', DB_PORT: '3306', DB_NAME: 'fixture_shop',
    DB_USERNAME: 'fixture_user', DB_PASSWORD: 'fixture-db-password',
    ADMIN_PASSWORD: 'fixture-admin-password', COOKIE_SECRET: 'fixture-cookie-secret',
};

function fixture(t) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'xsellpoint-private-service-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    for (const file of ['private-service.js', 'database.js']) {
        copyFileSync(path.join(__dirname, file), path.join(dir, file));
    }
    writeFileSync(path.join(dir, '.env'), Object.entries(runtime).map(([k, v]) => `${k}=${v}`).join('\n'));
    writeFileSync(path.join(dir, 'index.js'), `
        const [role] = process.argv.slice(2);
        if (process.argv.length !== 3 || !['server', 'worker'].includes(role) ||
            process.env.XSELLPOINT_PRIVATE_SERVICE !== '1' || process.env.DB_TYPE !== 'mysql' ||
            process.env.COOKIE_SECRET !== 'fixture-cookie-secret') process.exit(90);
        for (const signal of ['SIGINT', 'SIGTERM']) {
            process.on(signal, () => {
                console.log(role + ' stopping ' + signal);
                if (process.env.FIXTURE_STUCK !== role) {
                    setTimeout(() => { console.log(role + ' stopped'); process.exit(0); }, 40);
                }
            });
        }
        process.on('SIGUSR2', () => process.exit(Number(process.env.FIXTURE_EXIT_CODE)));
        console.log(role + ' ready ' + process.pid);
        setTimeout(() => process.exit(91), 15000);
    `);
    writeFileSync(path.join(dir, 'spawn-error.js'), `
        const cp = require('node:child_process');
        const spawn = cp.spawn;
        cp.spawn = (executable, args, options) => spawn(
            args[1] === 'worker' ? './no-such-executable' : executable, args, options,
        );
    `);
    return dir;
}

function start(t, env = {}, preload = []) {
    const dir = fixture(t);
    const app = spawn(process.execPath, [...preload, 'private-service.js'], {
        cwd: dir, env: { ...runtime, ...env }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    const exited = once(app, 'close');
    let closed = false;
    app.once('close', () => { closed = true; });
    let output = '';
    let errors = '';
    app.stderr.setEncoding('utf8').on('data', chunk => { errors += chunk; });
    app.stdout.setEncoding('utf8').on('data', chunk => { output += chunk; });
    t.after(() => {
        if (closed) return;
        if (app.exitCode === null && app.signalCode === null) app.kill('SIGKILL');
        for (const match of output.matchAll(/ ready (\d+)/g)) {
            try { process.kill(Number(match[1]), 'SIGKILL'); } catch (error) {
                if (error.code !== 'ESRCH') throw error;
            }
        }
    });
    function pid(role) {
        return Number(output.match(new RegExp(`${role} ready (\\d+)`))?.[1]);
    }
    async function ready() {
        const deadline = Date.now() + 4000;
        while ((!pid('server') || !pid('worker')) && app.exitCode === null && Date.now() < deadline) {
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        assert.ok(pid('server') && pid('worker'), output + errors);
        assert.equal([...output.matchAll(/ ready /g)].length, 2);
    }
    return { app, exited, pid, ready, output: () => output, errors: () => errors };
}

function assertGone(pid) {
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
}

test('private runtime requires explicit MySQL and process environment secrets before spawning', t => {
    const cwd = fixture(t);
    for (const [overrides, reason] of [
        [{ DB_TYPE: undefined }, /DB_TYPE=mysql/],
        [{ DB_TYPE: 'sqlite' }, /DB_TYPE=mysql/],
        [{ DB_TYPE: 'postgres' }, /DB_TYPE=mysql/],
        [{ DB_PORT: '0' }, /Invalid DB_PORT/],
        [{ DB_NAME: 'mysql' }, /reserved database name/],
        [{ DB_PASSWORD: undefined }, /Missing DB_PASSWORD/],
        [{ ADMIN_PASSWORD: undefined }, /Missing ADMIN_PASSWORD/],
        [{ COOKIE_SECRET: '  ' }, /Missing COOKIE_SECRET/],
    ]) {
        const env = { ...runtime, ...overrides };
        for (const key of Object.keys(env)) if (env[key] === undefined) delete env[key];
        const result = spawnSync(process.execPath, ['private-service.js'], { cwd, env, encoding: 'utf8', timeout: 4000 });
        assert.equal(result.status, 1, result.error?.message ?? result.stderr);
        assert.match(result.stderr, reason);
        assert.doesNotMatch(result.stderr, /fixture-(db-password|admin-password|cookie-secret)/);
        assert.equal(result.stdout, '');
    }
});

test('private config binds loopback and rejects invalid flags or modes without changing standalone binds', () => {
    const privateEnv = { ...runtime, XSELLPOINT_PRIVATE_SERVICE: '1' };
    for (const mode of ['server', 'worker']) {
        const config = createConfig(privateEnv, mode);
        assert.equal(config.apiOptions.hostname, '127.0.0.1');
        assert.equal(config.apiOptions.port, 3000);
        assert.equal(config.dbConnectionOptions.type, 'mysql');
        assert.equal(config.dbConnectionOptions.synchronize, false);
        assert.equal(config.schedulerOptions.runTasksInWorkerOnly, true);
    }
    for (const mode of ['init', 'seed', 'import', 'migrate']) {
        assert.throws(() => createConfig(privateEnv, mode), /server and worker/);
    }
    assert.throws(() => createConfig({ ...privateEnv, XSELLPOINT_PRIVATE_SERVICE: '0' }), /XSELLPOINT_PRIVATE_SERVICE/);
    assert.throws(() => createConfig({ ...privateEnv, DB_TYPE: 'postgres' }), /DB_TYPE=mysql/);
    assert.throws(() => createConfig({ ...privateEnv, COOKIE_SECRET: '' }), /Missing COOKIE_SECRET/);
    assert.equal(createConfig(runtime).apiOptions.hostname, '0.0.0.0');
    assert.equal(createConfig({ ...runtime, DB_TYPE: 'postgres' }).apiOptions.hostname, '0.0.0.0');
    assert.equal(createConfig({ ADMIN_PASSWORD: runtime.ADMIN_PASSWORD, COOKIE_SECRET: runtime.COOKIE_SECRET }).apiOptions.hostname, '127.0.0.1');
});

for (const signal of ['SIGTERM', 'SIGINT']) {
    test(`supervisor forwards ${signal} and waits for both roles`, { timeout: 5000 }, async t => {
        const service = start(t);
        await service.ready();
        service.app.kill(signal);
        assert.deepEqual(await service.exited, [0, null], service.errors());
        for (const role of ['server', 'worker']) {
            assert.ok(service.output().includes(`${role} stopping ${signal}`));
            assert.ok(service.output().includes(`${role} stopped`));
            assertGone(service.pid(role));
        }
    });
}

for (const [gone, code] of [['worker', 0], ['server', 23]]) {
    test(`unexpected ${gone} exit ${code} stops the other role and fails the service`, { timeout: 5000 }, async t => {
        const service = start(t, { FIXTURE_EXIT_CODE: String(code) });
        await service.ready();
        process.kill(service.pid(gone), 'SIGUSR2');
        assert.deepEqual(await service.exited, [1, null]);
        assert.match(service.errors(), new RegExp(`${gone} exited unexpectedly.*${code}`));
        const sibling = gone === 'worker' ? 'server' : 'worker';
        assert.ok(service.output().includes(`${sibling} stopping SIGTERM`));
        assert.ok(service.output().includes(`${sibling} stopped`));
        assertGone(service.pid(sibling));
    });
}

test('an asynchronous spawn error fails the service instead of leaving a role running', { timeout: 5000 }, async t => {
    const service = start(t, {}, ['--require', './spawn-error.js']);
    assert.deepEqual(await service.exited, [1, null]);
    assert.match(service.errors(), /worker.*ENOENT/);
    if (service.pid('server')) assertGone(service.pid('server'));
});

test('supervisor force-terminates an unresponsive role after the grace period', { timeout: 12000 }, async t => {
    const service = start(t, { FIXTURE_STUCK: 'worker' });
    await service.ready();
    service.app.kill('SIGTERM');
    assert.deepEqual(await service.exited, [1, null]);
    assert.match(service.errors(), /SIGKILL/);
    assert.match(service.output(), /server stopped/);
    assert.match(service.output(), /worker stopping SIGTERM/);
    assert.doesNotMatch(service.output(), /worker stopped/);
    assertGone(service.pid('worker'));
});
