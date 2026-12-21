import { toValidURL } from '@/shared/lib/check';

export type ConnectionLink = {
  origin: string;
  instanceId?: string;
  token?: string;
};
let pending: ConnectionLink | undefined;

// Consume the URL before the router or any error reporting sees the token.
export function readConnectionLink(url: URL, history: History) {
  if (url.pathname !== '/' && url.pathname !== '/device') return;
  const query = url.searchParams;
  if (!query.has('url') && !query.has('token')) return;
  const device = toValidURL(query.get('url') ?? '');
  const token = query.get('token')?.trim() || undefined;
  const instanceId = query.get('instanceId') || undefined;
  query.delete('instanceId');
  query.delete('url');
  query.delete('token');
  if (device && ['http:', 'https:'].includes(device.protocol)) {
    pending = { origin: device.origin, token, instanceId };
    url.pathname = '/device';
  }
  history.replaceState(history.state, '', url);
}

export function takeConnectionLink() {
  const value = pending;
  pending = undefined;
  return value;
}
