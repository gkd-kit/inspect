import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { readConnectionLink, takeConnectionLink } from './connectionLink';

test('直连参数在路由加载前移除，token 仅传给指定的设备一次', () => {
  const replaceState = vi.fn();
  const history = { replaceState } as unknown as History;
  const input = new URL(
    'https://i.gkd.li/?url=http%3A%2F%2Fdevice%3A8888&instanceId=A&token=abc%2B123',
  );
  readConnectionLink(input, history);
  assert.equal(replaceState.mock.calls[0][2].href, 'https://i.gkd.li/device');
  assert.deepEqual(takeConnectionLink(), {
    origin: 'http://device:8888',
    instanceId: 'A',
    token: 'abc+123',
  });
  assert.equal(takeConnectionLink(), undefined);
  for (const invalid of ['?token=secret', '?url=file:///x&token=secret']) {
    const url = new URL('https://i.gkd.li/' + invalid);
    readConnectionLink(url, history);
    assert.equal(url.search, '');
    assert.equal(takeConnectionLink(), undefined);
  }
});

test('v1.13.2 设备链接保留无 token 的连接入口', () => {
  const url = new URL('https://i.gkd.li/device?url=http://device:8888');
  readConnectionLink(url, { replaceState: vi.fn() } as unknown as History);
  assert.equal(url.search, '');
  assert.equal(takeConnectionLink()?.origin, 'http://device:8888');
});
