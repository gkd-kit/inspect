import assert from 'node:assert/strict';
import { afterEach, test, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

test.each([
  ['', null],
  ['?token=', null],
  ['?token=abc%2B123%26xyz&url=http://other&instanceId=other', 'abc+123&xyz'],
])(
  '设备跳转仅从查询参数读取 token，地址与实例由设备提供 %s',
  async (search, token) => {
    const origin = 'http://192.168.1.2:8888';
    const replace = vi.fn();
    vi.stubGlobal('location', { origin, search, replace });
    vi.stubGlobal('document', {
      getElementById: (id: string) =>
        id === 'gkd-info'
          ? {
              textContent: JSON.stringify({
                instanceId: 'A',
                authRequired: true,
              }),
            }
          : null,
    });

    await import('./connect.ts');

    assert.equal(replace.mock.calls.length, 1);
    const target = new URL(replace.mock.calls[0][0]);
    assert.equal(target.origin, 'https://i.gkd.li');
    assert.equal(target.pathname, '/');
    assert.equal(target.hash, '');
    assert.deepEqual(Object.fromEntries(target.searchParams), {
      url: origin,
      instanceId: 'A',
      ...(token ? { token } : {}),
    });
  },
);
