import { computed, shallowRef } from 'vue';
import type { Snapshot } from '@/entities/snapshot/types';
import type { ListResult, ServerInfo } from '@/features/device-control/types';
import { RpcException } from './rpc';
import { createDeviceAuth, type RequestToken } from './deviceAuth';
import type { ConnectionLink } from './connectionLink';
import { message } from '@/shared/services/feedback';
import { enhanceFetch } from '@/features/network-access/enhanceFetch';
import type { GmXhrOptions } from '@/shared/api/gm';

type ReqId = { id: number };

const createDeviceApi = (
  origin: string,
  signal: AbortSignal,
  requestToken: RequestToken,
  link?: ConnectionLink,
) => {
  const authenticated = createDeviceAuth(origin, signal, requestToken, link);
  const baseRpc = async (
    name: string,
    data: Record<string, unknown>,
    xhrDetails?: (arg: GmXhrOptions) => GmXhrOptions,
  ) => {
    if (!origin) {
      throw new Error(`origin must exist`);
    }
    const u = new URL(`/api/` + name, origin);
    return authenticated((token) =>
      enhanceFetch(
        u,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(data),
          signal,
        },
        xhrDetails,
      ),
    ).catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError')
        throw error;
      message.error(
        error instanceof RpcException
          ? error.path
            ? `${error.path}: ${error.message}`
            : error.message
          : `接口错误:${name}:${error instanceof Error ? error.message : String(error)}`,
      );
      throw error;
    });
  };
  const jsonRpc = async <T extends object>(
    name: string,
    data: Record<string, unknown> = {},
  ): Promise<T> => {
    return baseRpc(name, data).then((r) => r.json());
  };
  const api = {
    getServerInfo: () => jsonRpc<ServerInfo>('getServerInfo'),
    getSnapshot: (data: ReqId) => jsonRpc<Snapshot>('getSnapshot', data),
    getScreenshot: async (data: ReqId) => {
      const response = await baseRpc('getScreenshot', data, (options) => {
        options.responseType = 'arraybuffer';
        return options;
      });
      return response.arrayBuffer();
    },
    captureSnapshot: () => jsonRpc<Snapshot>('captureSnapshot'),
    getSnapshots: async () => {
      // GKD v1.13.2 returns the array directly.
      const result = await jsonRpc<ListResult<Snapshot> | Snapshot[]>(
        'getSnapshots',
      );
      return Array.isArray(result) ? result : result.items;
    },
    updateSubscription: async (data: Record<string, unknown>) => {
      await jsonRpc('updateSubscription', {
        ...data,
        id: -1,
        name: '内存订阅',
        version: 0,
      });
    },
    execSelector: async (data: {
      selector: string;
      action?: string;
      fastQuery?: boolean;
    }) => {
      data = structuredClone(data);
      data.action ||= undefined;
      return jsonRpc<{ action: string; result: boolean }>('execSelector', data);
    },
    deleteSnapshot: async (data: ReqId) => {
      await jsonRpc('deleteSnapshot', data);
    },
  };
  return api;
};

export type DeviceApi = ReturnType<typeof createDeviceApi>;
export const useDeviceApi = (requestToken: RequestToken) => {
  let preparing: AbortController | undefined;
  const connection = shallowRef<{
    origin: string;
    serverInfo: ServerInfo;
    api: DeviceApi;
    controller: AbortController;
  }>();
  const disconnectedApi = createDeviceApi(
    '',
    new AbortController().signal,
    requestToken,
  );
  const prepareConnection = async (origin: string, link?: ConnectionLink) => {
    preparing?.abort();
    const controller = new AbortController();
    preparing = controller;
    const api = createDeviceApi(origin, controller.signal, requestToken, link);
    try {
      const info = await api.getServerInfo();
      const snapshots = await api.getSnapshots();
      return { origin, serverInfo: info, snapshots, api, controller };
    } catch (error) {
      controller.abort();
      throw error;
    } finally {
      if (preparing === controller) preparing = undefined;
    }
  };
  const applyConnection = (value: NonNullable<typeof connection.value>) => {
    connection.value?.controller.abort();
    connection.value = value;
  };
  const disconnect = () => {
    preparing?.abort();
    connection.value?.controller.abort();
    connection.value = undefined;
  };
  return {
    origin: computed(() => connection.value?.origin),
    serverInfo: computed(() => connection.value?.serverInfo),
    api: computed(() => connection.value?.api ?? disconnectedApi),
    prepareConnection,
    applyConnection,
    disconnect,
  };
};
