import assert from 'node:assert/strict';
import { afterEach, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('@/features/network-access/enhanceFetch', () => ({
  enhanceFetch: mocks.fetch,
}));
vi.mock('@/shared/services/feedback', () => ({ message: { error: vi.fn() } }));
import { useDeviceApi } from './api';

test('a connection prepares all data before switching and API objects retain their original device', async () => {
  const gate = Promise.withResolvers<Response>();
  mocks.fetch.mockImplementation((url: URL) => {
    if (url.origin === 'http://second' && url.pathname.endsWith('getSnapshots'))
      return gate.promise;
    return Promise.resolve(
      Response.json(
        url.pathname.endsWith('getServerInfo')
          ? {
              device: { manufacturer: url.hostname },
              gkdAppInfo: { versionName: '1' },
            }
          : { items: [] },
        { headers: { 'GKD-RPC-Status': 'ok' } },
      ),
    );
  });
  const device = useDeviceApi(vi.fn());
  const first = await device.prepareConnection('http://first');
  assert.equal(device.origin.value, undefined);
  device.applyConnection(first);
  const oldApi = device.api.value;
  const preparing = device.prepareConnection('http://second');
  assert.equal(device.origin.value, 'http://first');
  assert.equal(device.api.value, oldApi);
  gate.resolve(
    Response.json(
      { items: [{ id: 2 }] },
      { headers: { 'GKD-RPC-Status': 'ok' } },
    ),
  );
  const second = await preparing;
  assert.equal(device.origin.value, 'http://first');
  device.applyConnection(second);
  assert.equal(first.controller.signal.aborted, true);
  assert.equal(device.origin.value, 'http://second');
  assert.equal(second.snapshots[0].id, 2);
  await assert.rejects(oldApi.getScreenshot({ id: 1 }), { name: 'AbortError' });
  const [url, init] = mocks.fetch.mock.calls.at(-1)!;
  assert.equal(url.origin, 'http://first');
  assert.equal(init.signal.aborted, true);
  device.disconnect();
  assert.equal(second.controller.signal.aborted, true);
  assert.equal(device.origin.value, undefined);
});

test.each([
  { version: '1.13.2', list: [{ id: 7 }], ack: { message: 'success' } },
  { version: 'current', list: { items: [{ id: 7 }] }, ack: {} },
])(
  '设备 API 统一 $version 的快照列表和无返回值响应',
  async ({ version, list, ack }) => {
    const responses = new Map<string, unknown>([
      ['/api/getServerInfo', { gkdAppInfo: { versionName: version } }],
      ['/api/getSnapshots', list],
      ['/api/getSnapshot', { id: 7 }],
      ['/api/deleteSnapshot', ack],
      ['/api/updateSubscription', ack],
    ]);
    mocks.fetch.mockImplementation(async (url: URL, init: RequestInit) => {
      assert.equal(init.method, 'POST');
      assert.ok(responses.has(url.pathname));
      const data = JSON.parse(String(init.body));
      if (url.pathname === '/api/getSnapshot')
        assert.deepEqual(data, { id: 7 });
      if (url.pathname === '/api/getSnapshots') assert.deepEqual(data, {});
      return Response.json(responses.get(url.pathname), {
        headers: { 'GKD-RPC-Status': 'ok' },
      });
    });
    const { api, snapshots } = await useDeviceApi(vi.fn()).prepareConnection(
      'http://device',
    );
    assert.deepEqual(snapshots, [{ id: 7 }]);
    assert.deepEqual(await api.getSnapshot({ id: 7 }), { id: 7 });
    assert.equal(await api.deleteSnapshot({ id: 7 }), undefined);
    assert.equal(await api.updateSubscription({ apps: [] }), undefined);
  },
);

afterEach(() => vi.unstubAllGlobals());

function mockDevice() {
  const storage = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  const server = { id: 'A', token: 'first' };
  const requests: { path: string; auth: string | null; body: string }[] = [];
  mocks.fetch.mockImplementation(async (url: URL, init: RequestInit) => {
    const auth = new Headers(init.headers).get('Authorization');
    assert.equal(url.search, '');
    requests.push({ path: url.pathname, auth, body: String(init.body) });
    const ok = auth === 'Bearer ' + server.token;
    const headers = {
      'GKD-Instance-Id': server.id,
      'GKD-RPC-Status': ok ? 'ok' : 'error',
    };
    if (!ok)
      return Response.json(
        { code: 'UNAUTHORIZED', message: 'invalid' },
        { headers },
      );
    if (url.pathname.endsWith('getScreenshot'))
      return new Response(new Uint8Array([1, 2]), { headers });
    return Response.json({ items: [] }, { headers });
  });
  return { server, requests, storage };
}

test('按实例和来源隔离凭证，直连首包携带 token，手动连接从响应头识别实例', async () => {
  const { requests, server, storage } = mockDevice();
  const origin = 'http://device';
  const prompt = vi.fn(async () => server.token);
  const client = useDeviceApi(prompt);
  await client.prepareConnection(origin, {
    origin,
    instanceId: 'A',
    token: 'first',
  });
  assert.deepEqual(
    requests.map((r) => r.auth),
    ['Bearer first', 'Bearer first'],
  );
  server.id = 'B';
  server.token = 'second';
  await client.prepareConnection(origin);
  assert.equal(requests[2].auth, null);
  assert.equal(prompt.mock.calls.length, 1);
  assert.equal(storage.size, 2);
  server.id = 'A';
  server.token = 'first';
  await client.prepareConnection(origin, { origin, instanceId: 'A' });
  assert.equal(requests.at(-2)?.auth, 'Bearer first');
  await client.prepareConnection(origin);
  assert.equal(requests.at(-3)?.auth, null);
  assert.equal(requests.at(-2)?.auth, 'Bearer first');
  assert.equal(prompt.mock.calls.length, 1);
  await client.prepareConnection('http://other', {
    origin: 'http://other',
    instanceId: 'A',
  });
  assert.equal(requests.at(-3)?.auth, null);
  assert.equal(prompt.mock.calls.length, 2);
});

test('重置 token 后并发请求合并弹窗，重新输入后重试原始 JSON 和二进制请求', async () => {
  const { requests, server, storage } = mockDevice();
  const origin = 'http://device';
  const prompt = vi
    .fn()
    .mockResolvedValueOnce('wrong')
    .mockResolvedValueOnce('new');
  const client = useDeviceApi(prompt);
  const { api } = await client.prepareConnection(origin, {
    origin,
    token: 'first',
  });
  server.token = 'new';
  const [image] = await Promise.all([
    api.getScreenshot({ id: 9 }),
    api.deleteSnapshot({ id: 7 }),
  ]);
  assert.deepEqual([...new Uint8Array(image)], [1, 2]);
  assert.equal(prompt.mock.calls.length, 2);
  assert.deepEqual([...storage.values()], ['new']);
  const deletions = requests.filter((r) => r.path.endsWith('deleteSnapshot'));
  assert.deepEqual(
    deletions.map((r) => r.auth),
    ['Bearer first', 'Bearer wrong', 'Bearer new'],
  );
  assert.ok(deletions.every((r) => r.body === '{"id":7}'));
  server.id = 'B';
  await assert.rejects(api.deleteSnapshot({ id: 7 }), /设备实例已变化/);
  assert.equal(prompt.mock.calls.length, 2);
});

test('取消认证、断开连接和普通业务错误不会重放请求', async () => {
  const { requests } = mockDevice();
  const prompt = vi.fn(async () => {
    throw new DOMException('cancel', 'AbortError');
  });
  const client = useDeviceApi(prompt);
  await assert.rejects(client.prepareConnection('http://device'), {
    name: 'AbortError',
  });
  assert.equal(requests.length, 1);
  const started = Promise.withResolvers<void>();
  const waiting = useDeviceApi(
    (_origin, _invalid, signal) =>
      new Promise((_, reject) => {
        started.resolve();
        signal.addEventListener('abort', () => reject(signal.reason));
      }),
  );
  const pending = waiting.prepareConnection('http://device');
  await started.promise;
  waiting.disconnect();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(requests.length, 2);
  mocks.fetch.mockResolvedValueOnce(
    Response.json(
      { code: 'INVALID_REQUEST', message: 'bad' },
      { headers: { 'GKD-RPC-Status': 'error' } },
    ),
  );
  await assert.rejects(client.prepareConnection('http://device'), /bad/);
  assert.equal(prompt.mock.calls.length, 1);
});
