// Executed by the device's public landing page. Build a fresh URL without any incoming query.
const info = JSON.parse(document.getElementById('gkd-info')!.textContent!);
if (info.instanceId && info.authRequired) {
  const target = new URL('https://i.gkd.li/');
  target.searchParams.set('url', location.origin);
  target.searchParams.set('instanceId', info.instanceId);
  location.replace(target.href);
}
