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
test('keep built adapter defaults and pin the preview environment', () => {
  const hooks = loopback([4346]).hooks;
  const setup = hooks['astro:config:setup'];
  const original = process.env.HOST;
  try {
    process.env.HOST = '0.0.0.0';
    setup({ command: 'build', updateConfig: assert.fail });
    hooks['astro:config:done']({ command: 'build', config: {} });
    assert.equal(process.env.HOST, '0.0.0.0');
    let selected;
    setup({ command: 'preview', updateConfig: value => { selected = value; } });
    assert.deepEqual(selected.server, { host: '127.0.0.1', port: 4346 });
    assert.equal(process.env.HOST, '127.0.0.1');
  } finally {
    if (original === undefined) delete process.env.HOST;
    else process.env.HOST = original;
  }
});
