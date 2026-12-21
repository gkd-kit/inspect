// Only the token comes from the query. The page determines the device and instance.
const info = JSON.parse(document.getElementById('gkd-info')!.textContent!);
if (info.instanceId && info.authRequired) {
  const target = new URL('https://i.gkd.li/');
  target.searchParams.set('url', location.origin);
  target.searchParams.set('instanceId', info.instanceId);
  const token = new URLSearchParams(location.search).get('token');
  if (token) target.searchParams.set('token', token);
  location.replace(target.href);
}

export {};
