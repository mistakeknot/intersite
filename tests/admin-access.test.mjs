import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAdminPath, withAdminAccess, adminResponse } from '../src/lib/admin-access.ts';

const verified = { status: 'verified' };
const primary = { id: 'primary', emailAddress: 'dev@example.invalid', verification: verified };
const github = {
  provider: 'github', providerUserId: '42', username: 'example-user', verification: verified,
};
const emailList = { INTERSITE_AUTH_EMAILS: ' , dev@EXAMPLE.invalid , ' };
const githubList = { INTERSITE_AUTH_USERNAMES: ' Example-User, ' };

function fixture(user = {}, auth = { isAuthenticated: true, userId: 'user_1' }) {
  let reads = 0;
  let lookups = 0;
  const context = {
    request: new Request('https://example.invalid/admin'),
    locals: {
      auth: () => auth,
      currentUser: async () => {
        lookups++;
        if (user instanceof Error) throw user;
        if (user === null) return null;
        return { id: 'user_1', primaryEmailAddressId: 'primary', emailAddresses: [primary],
          externalAccounts: [], ...user };
      },
    },
  };
  return {
    read: (env) => withAdminAccess(context, async () => { reads++; return 'private'; }, env),
    counts: () => [reads, lookups],
  };
}

for (const [label, user, env, auth] of [
  ['no list', {}, {}],
  ['empty tokens', {}, { INTERSITE_AUTH_EMAILS: ' , ,', INTERSITE_AUTH_USERNAMES: ' , ' }],
  ['unknown primary', { primaryEmailAddressId: null }, emailList],
  ['secondary only', { primaryEmailAddressId: 'other' }, emailList],
  ['unverified email', { emailAddresses: [{ ...primary, verification: null }] }, emailList],
  ['different email', {}, { INTERSITE_AUTH_EMAILS: 'else@example.invalid' }],
  ['untrusted local username', { username: github.username }, githubList],
  ['wrong provider', { externalAccounts: [{ ...github, provider: 'google' }] }, githubList],
  ['unverified linked account', { externalAccounts: [{ ...github, verification: { status: 'pending' } }] }, githubList],
  ['no provider ID', { externalAccounts: [{ ...github, providerUserId: '' }] }, githubList],
  ['wrong linked account', { externalAccounts: [{ ...github, username: 'someone-else' }] }, githubList],
  ['missing record', null, emailList],
  ['banned user', { banned: true }, emailList],
  ['locked user', { locked: true }, emailList],
  ['different record', { id: 'user_2' }, emailList],
  ['lookup failed', new Error('fixture only'), emailList],
  ['missing user ID', {}, emailList, { isAuthenticated: true }],
  ['invalid shape', { emailAddresses: [null] }, emailList],
]) {
  test(label + ' denies before any collection read', async () => {
    const f = fixture(user, auth);
    const response = await f.read(env);
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(await response.text(), 'Forbidden');
    assert.equal(f.counts()[0], 0);
  });
}

test('anonymous requests go only to sign-in and never read draft data', async () => {
  const f = fixture({}, { isAuthenticated: false, userId: null });
  const response = await f.read(emailList);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('Location'), '/sign-in');
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(f.counts(), [0, 0]);
});

test('a verified primary address or linked GitHub user can match', async () => {
  assert.equal(await fixture().read(emailList), 'private');
  const f = fixture({ externalAccounts: [github] });
  assert.equal(await f.read({ ...githubList, INTERSITE_AUTH_EMAILS: 'other@example.invalid' }), 'private');
  assert.equal(await f.read(githubList), 'private');
  assert.deepEqual(f.counts(), [2, 1]);
});

test('cache controls cover successful renders, redirects and errors', async () => {
  for (const status of [200, 303, 403, 500]) {
    const response = await adminResponse(async () => new Response(null, { status }));
    assert.equal(response.status, status);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  }
  const response = await adminResponse(async () => { throw new Error('fixture only'); });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.equal((await adminResponse(async () => undefined)).status, 403);
});

test('classifies admin paths without changing public or sign-in pages', () => {
  for (const path of ['/admin', '/admin/', '/admin/a', '//admin', '/ADMIN', '/%61dmin', '/admin%2Findex']) {
    assert.equal(isAdminPath(path), true, path);
  }
  for (const path of ['/', '/projects/', '/experiments/', '/sign-in', '/_astro/index.css']) {
    assert.equal(isAdminPath(path), false, path);
  }
});
