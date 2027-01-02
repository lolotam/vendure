'use strict';

const { spawn } = require('node:child_process');
const { resolveDatabase } = require('./database');

const PRIVATE_SERVICE_FLAG = 'XSELLPOINT_PRIVATE_SERVICE';
const ROLES = ['server', 'worker'];
const SHUTDOWN_GRACE_MS = 8000;

function resolvePrivateDatabase(env, mode) {
    if (env[PRIVATE_SERVICE_FLAG] !== undefined && env[PRIVATE_SERVICE_FLAG] !== '1') {
        throw new Error(`Invalid ${PRIVATE_SERVICE_FLAG}`);
    }
    if (!ROLES.includes(mode)) throw new Error('Private service allows only server and worker modes');
    if (env.DB_TYPE !== 'mysql') throw new Error('Private service requires DB_TYPE=mysql');
    const database = resolveDatabase(env, mode);
    for (const name of ['ADMIN_PASSWORD', 'COOKIE_SECRET']) {
        if (typeof env[name] !== 'string' || !env[name].trim()) throw new Error(`Missing ${name}`);
    }
    return database;
}

function supervise(env) {
    const children = new Set();
    let stopping = false;
    let deadline;

    function shutdown(signal) {
        if (stopping) return;
        stopping = true;
        if (children.size === 0) return;
        deadline = setTimeout(() => {
            console.error('Private service shutdown timed out; sending SIGKILL');
            process.exitCode = 1;
            // PID 1 must exit even if the kernel does not promptly report a forced child exit.
            deadline = setTimeout(() => process.exit(1), 1000);
            for (const child of children) child.kill('SIGKILL');
        }, SHUTDOWN_GRACE_MS);
        for (const child of children) child.kill(signal);
    }

    function forget(child) {
        children.delete(child);
        if (children.size === 0) clearTimeout(deadline);
    }

    function fail(message) {
        console.error(`Private service: ${message}`);
        process.exitCode = 1;
        shutdown('SIGTERM');
    }

    for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => shutdown(signal));
    for (const role of ROLES) {
        try {
            const child = spawn(process.execPath, ['index.js', role], {
                cwd: __dirname,
                env: { ...env, [PRIVATE_SERVICE_FLAG]: '1' },
                stdio: 'inherit',
            });
            children.add(child);
            child.on('error', error => {
                if (!child.pid) forget(child);
                fail(`${role} subprocess error (${error.code || 'unknown error'})`);
            });
            child.once('exit', (code, signal) => {
                forget(child);
                if (!stopping) fail(`${role} exited unexpectedly (${signal || `code ${code}`})`);
            });
        } catch (error) {
            fail(`${role} subprocess could not start (${error.code || 'unknown error'})`);
            break;
        }
    }
}

if (require.main === module) {
    try {
        if (process.argv.length !== 2) throw new Error('Usage: node private-service.js');
        resolvePrivateDatabase(process.env, 'server');
        supervise(process.env);
    } catch (error) {
        console.error(`Private service: ${error.message}`);
        process.exitCode = 1;
    }
}

module.exports = { PRIVATE_SERVICE_FLAG, resolvePrivateDatabase };
