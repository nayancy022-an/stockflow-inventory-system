import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const readSource = (path) =>
  readFile(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('exposes login and registration as public routes while protecting app pages', async () => {
  const appSource = await readSource('App.tsx');

  assert.match(appSource, /import \{ PublicRoute \} from ['"]\.\/auth\/PublicRoute['"]/);
  assert.match(
    appSource,
    /<Route element=\{<PublicRoute \/>\}>[\s\S]*?<Route path="\/login"[\s\S]*?<Route path="\/register"[\s\S]*?<\/Route>/,
  );
  assert.match(appSource, /<Route element=\{<ProtectedRoute \/>\}>/);
});

test('registration form validates confirmation and uses the auth context', async () => {
  const registerSource = await readSource('pages/RegisterPage.tsx');

  assert.match(registerSource, /const \{ register \} = useAuth\(\)/);
  assert.match(registerSource, /password !== confirmPassword/);
  assert.match(registerSource, /name="Name"|id="register-name"/);
  assert.match(registerSource, /name="Email"|id="register-email"/);
  assert.match(registerSource, /name="Password"|id="register-password"/);
  assert.match(registerSource, /name="Confirm Password"|id="confirm-password"/);
  assert.match(registerSource, /register\(trimmedName, trimmedEmail, password\)/);
  assert.match(registerSource, /Already have an account\?/);
});

test('login links to registration and authenticated layout signs out to login', async () => {
  const [loginSource, layoutSource] = await Promise.all([
    readSource('pages/LoginPage.tsx'),
    readSource('components/layout/Layout.tsx'),
  ]);

  assert.match(loginSource, /<Link to="\/register"[\s\S]*?Create Account/);
  assert.match(layoutSource, /await logout\(\)/);
  assert.match(layoutSource, /navigate\('\/login',/);
  assert.match(layoutSource, /Sign out/);
  assert.match(layoutSource, /typeof authNotice === 'string'/);
  assert.match(layoutSource, /role="status"/);
});
