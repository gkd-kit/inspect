import type { ConnectionLink } from './connectionLink';
import { readRpcResponse, RpcException } from './rpc';

export type RequestToken = (
  origin: string,
  invalid: boolean,
  signal: AbortSignal,
) => Promise<string>;

export function createDeviceAuth(
  origin: string,
  signal: AbortSignal,
  requestToken: RequestToken,
  link?: ConnectionLink,
) {
  // Instance IDs are public. Never reuse a stored credential at a different origin.
  const key = (id: string) => `device_token:${origin}:${id}`;
  const hint = link?.origin === origin ? link : undefined;
  let token =
    hint?.token ||
    (hint?.instanceId ? sessionStorage.getItem(key(hint.instanceId)) : null);
  let renewal: Promise<string> | undefined;
  let instanceId: string | null = null;

  return async (send: (token: string | null) => Promise<Response>) => {
    for (;;) {
      const sent = token;
      const response = await send(sent);
      const id = response.headers.get('GKD-Instance-Id');
      signal.throwIfAborted();
      if (instanceId && id !== instanceId) {
        throw new Error('设备实例已变化，请重新连接');
      }
      instanceId = id;
      try {
        await readRpcResponse(response);
        signal.throwIfAborted();
        if (
          id &&
          sent &&
          sent === token &&
          sessionStorage.getItem(key(id)) !== sent
        ) {
          sessionStorage.setItem(key(id), sent);
        }
        return response;
      } catch (error) {
        if (!(error instanceof RpcException && error.code === 'UNAUTHORIZED'))
          throw error;
        signal.throwIfAborted();
        // Another request may already have replaced the rejected credential.
        if (sent !== token) continue;
        const cached = id && sessionStorage.getItem(key(id));
        if (cached && cached !== sent) {
          token = cached;
          continue;
        }
        if (id && cached) sessionStorage.removeItem(key(id));
        renewal ??= requestToken(origin, !!sent, signal).finally(() => {
          renewal = undefined;
        });
        token = await renewal;
        signal.throwIfAborted();
      }
    }
  };
}
