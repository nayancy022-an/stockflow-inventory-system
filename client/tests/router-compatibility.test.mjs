import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  BrowserRouter,
  Link,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';

test('exports every React Router API used by the application', () => {
  const exportsUsedByApp = [
    BrowserRouter,
    Link,
    Navigate,
    NavLink,
    Outlet,
    Route,
    Routes,
    useLocation,
    useNavigate,
  ];

  for (const exported of exportsUsedByApp) {
    assert.notEqual(exported, undefined);
  }

  assert.equal(typeof useLocation, 'function');
  assert.equal(typeof useNavigate, 'function');
});

test('maps unknown application paths to a not-found page', async () => {
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');

  assert.match(appSource, /import NotFoundPage from ['"]\.\/pages\/NotFoundPage['"]/);
  assert.match(appSource, /<Route path="\*" element=\{<NotFoundPage \/>}/);
});
