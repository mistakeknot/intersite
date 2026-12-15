import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loopback } from '../scripts/loopback.mjs';

test('reject network access and unreviewed ports before Astro starts', () => {
  const check = loopback([4346]).hooks['astro:config:done'];
  const local = { host: '127.0.0.1', port: 4346 };
  const strict = { strictPort: true };
  const validate = (server, vite = { server: strict, preview: strict }) =>
    check({ config: { server, vite } });
  validate(local);
  for (const host of [true, '0.0.0.0', '::', '192.168.1.10']) {
    assert.throws(() => validate({ ...local, host }), /loopback/);
  }
  assert.throws(() => validate({ ...local, port: 3000 }), /loopback/);
  for (const override of [{ strictPort: false }, { hmr: { port: 24678 } }, { ws: { host: '::' } }, { middlewareMode: true }]) {
    assert.throws(() => validate(local, { server: { ...strict, ...override }, preview: strict }), /loopback/);
  }
  assert.throws(() => validate(local, { server: strict, preview: {} }), /loopback/);
  for (const override of [{ host: '::' }, { port: 3000 }]) {
    const unsafe = { ...strict, ...override };
    assert.throws(() => validate(local, { server: unsafe, preview: strict }), /loopback/);
    assert.throws(() => validate(local, { server: strict, preview: unsafe }), /loopback/);
  }
});
