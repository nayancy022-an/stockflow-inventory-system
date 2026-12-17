import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function loadTypeScriptModule(path) {
  const source = await readFile(new URL(`../src/${path}`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
}

test('coalesces concurrent refresh attempts into one operation', async () => {
  const { createRefreshCoordinator } = await loadTypeScriptModule('api/refreshCoordinator.ts');
  let resolveRefresh;
  let calls = 0;
  const coordinator = createRefreshCoordinator(() => {
    calls += 1;
    return new Promise((resolve) => {
      resolveRefresh = resolve;
    });
  }, () => {});

  const requests = Array.from({ length: 8 }, () => coordinator.refresh());
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 1);

  resolveRefresh({ accessToken: 'rotated' });
  const responses = await Promise.all(requests);
  assert.deepEqual(responses, Array(8).fill({ accessToken: 'rotated' }));
});

test('refresh failure clears auth once and prevents retry loops', async () => {
  const { createRefreshCoordinator } = await loadTypeScriptModule('api/refreshCoordinator.ts');
  let authenticated = true;
  let calls = 0;
  let failures = 0;
  const coordinator = createRefreshCoordinator(async () => {
    calls += 1;
    throw new Error('refresh rejected');
  }, () => {
    authenticated = false;
    failures += 1;
  });

  await assert.rejects(coordinator.refresh(), /refresh rejected/);
  await assert.rejects(coordinator.refresh(), /disabled/);
  assert.equal(authenticated, false);
  assert.equal(failures, 1);
  assert.equal(calls, 1);
});

test('logout failure still clears local session and reports unconfirmed revocation', async () => {
  const { logoutAndClear } = await loadTypeScriptModule('auth/logoutLifecycle.ts');
  let accessToken = 'in-memory-token';
  let user = { id: 1 };

  const serverRevocationConfirmed = await logoutAndClear(
    async () => {
      assert.equal(accessToken, null);
      assert.equal(user, null);
      throw new Error('network unavailable');
    },
    () => {
      accessToken = null;
      user = null;
    },
  );

  assert.equal(serverRevocationConfirmed, false);
  assert.equal(accessToken, null);
  assert.equal(user, null);
});

test('auth context and route guards consume refresh failure state', async () => {
  const [axiosSource, contextSource, routeSource, layoutSource] = await Promise.all([
    readFile(new URL('../src/api/axiosClient.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/auth/AuthContext.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/auth/ProtectedRoute.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/layout/Layout.tsx', import.meta.url), 'utf8'),
  ]);

  assert.match(axiosSource, /createRefreshCoordinator/);
  assert.match(axiosSource, /refreshSession\(\)/);
  assert.match(contextSource, /registerSessionExpiredHandler/);
  assert.match(contextSource, /setUser\(null\)/);
  assert.match(routeSource, /if \(!user\) return <Navigate to="\/login" replace \/>/);
  assert.match(layoutSource, /serverRevocationConfirmed/);
  assert.match(layoutSource, /navigate\('\/login'/);
});
