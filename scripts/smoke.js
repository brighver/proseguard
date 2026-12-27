import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.SMOKE_PORT || 4399);

const child = spawn(process.execPath, ['scripts/serve.js'], {
  cwd: root,
  env: { ...process.env, PORT: String(port) },
  stdio: ['ignore', 'pipe', 'inherit'],
});

let crashed = false;
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('server did not start within 5 seconds')), 5000);
  child.stdout.on('data', (chunk) => {
    if (String(chunk).includes('playground:')) {
      clearTimeout(timer);
      resolve();
    }
  });
  child.on('exit', (code) => {
    crashed = true;
    clearTimeout(timer);
    reject(new Error(`server exited early with code ${code}`));
  });
});

const checks = [
  { route: '/playground/', status: 200, type: 'text/html', needle: 'proseguard' },
  { route: '/playground/styles.css', status: 200, type: 'text/css', needle: '.workbench' },
  { route: '/playground/app.js', status: 200, type: 'text/javascript', needle: 'lintCommitMessage' },
  { route: '/src/engine.js', status: 200, type: 'text/javascript', needle: 'export function lintText' },
  { route: '/src/rules/commit.js', status: 200, type: 'text/javascript', needle: 'commitRules' },
  { route: '/rules/rules.json', status: 200, type: 'application/json', needle: 'STYLE-01' },
  { route: '/%2e%2e%2f%2e%2e%2fpackage.json', status: 403, type: null, needle: null },
  { route: '/does-not-exist', status: 404, type: null, needle: null },
];

let failed = 0;
try {
  const rootResponse = await fetch(`http://localhost:${port}/`, { redirect: 'manual' });
  if (rootResponse.status !== 302 || rootResponse.headers.get('location') !== '/playground/') {
    failed += 1;
    console.error(`FAIL /: expected 302 to /playground/, got ${rootResponse.status}`);
  } else {
    console.log('ok / -> /playground/');
  }

  for (const check of checks) {
    const response = await fetch(`http://localhost:${port}${check.route}`, { redirect: 'manual' });
    const body = await response.text();
    const type = response.headers.get('content-type') ?? '';
    const typeOk = check.type === null || type.includes(check.type);
    const bodyOk = check.needle === null || body.includes(check.needle);
    const ok = response.status === check.status && typeOk && bodyOk;
    if (ok) {
      console.log(`ok ${check.route}`);
    } else {
      failed += 1;
      console.error(`FAIL ${check.route}: status=${response.status} type=${type}`);
    }

    if (check.route === '/rules/rules.json') {
      const data = JSON.parse(body);
      if (!Array.isArray(data.rules) || data.rules.length !== 25) {
        failed += 1;
        console.error(`FAIL rules.json: expected 25 pattern rules, got ${data.rules?.length}`);
      }
    }
  }
} finally {
  if (!crashed) child.kill();
}

if (failed > 0) {
  console.error(`\n${failed} smoke check(s) failed.`);
  process.exitCode = 1;
} else {
  console.log('\nPlayground smoke checks passed.');
}
