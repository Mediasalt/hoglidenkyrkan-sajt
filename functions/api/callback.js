/* /api/callback – GitHub skickar tillbaka hit efter inloggningen. Byter koden mot en åtkomstnyckel
   och lämnar den till /admin-fönstret (Decap CMS) – bara om det fönstret ligger på en av sajtens egna adresser. */
const TILLATNA = ['https://www.hoglidenkyrkan.se', 'https://hoglidenkyrkan.se', 'https://hoglidenkyrkan-sajt.pages.dev'];

function svar(status, innehall, origins) {
  const msg = `authorization:github:${status}:${JSON.stringify(innehall)}`;
  const html = `<!doctype html><html lang="sv"><head><meta charset="utf-8"><title>Inloggning</title></head><body>
<p>${status === 'success' ? 'Inloggad – fönstret stängs.' : 'Inloggningen misslyckades. Stäng fönstret och försök igen.'}</p>
<script>
(function () {
  var tillatna = ${JSON.stringify(origins)};
  var msg = ${JSON.stringify(msg)};
  if (!window.opener) return;
  window.addEventListener('message', function (e) {
    if (tillatna.indexOf(e.origin) === -1) return;
    window.opener.postMessage(msg, e.origin);
  }, false);
  window.opener.postMessage('authorizing:github', '*');
})();
</script></body></html>`;
  return new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'set-cookie': 'decap_oauth_state=; Path=/api/callback; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
    },
  });
}

export async function onRequestGet({ env, request }) {
  const url = new URL(request.url);
  const origins = [...new Set([...TILLATNA, url.origin])];
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookie = (request.headers.get('cookie') || '').match(/(?:^|;\s*)decap_oauth_state=([a-f0-9]+)/);
  if (!code || !state || !cookie || cookie[1] !== state) return svar('error', { message: 'Ogiltig inloggning (state)' }, origins);
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) return svar('error', { message: 'OAuth-uppgifter saknas i Cloudflare' }, origins);
  try {
    const r = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'hoglidenkyrkan-decap-oauth' },
      body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: `${url.origin}/api/callback` }),
    });
    const d = await r.json();
    if (!d.access_token) return svar('error', { message: d.error_description || d.error || 'Ingen nyckel från GitHub' }, origins);
    return svar('success', { token: d.access_token, provider: 'github' }, origins);
  } catch (e) {
    return svar('error', { message: 'Kunde inte nå GitHub' }, origins);
  }
}
