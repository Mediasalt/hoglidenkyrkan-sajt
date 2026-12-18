/* /api/auth – startar GitHub-inloggningen för /admin (Decap CMS).
   Miljövariabler (Cloudflare → Pages → Settings → Variables):
     GITHUB_CLIENT_ID      Client ID från GitHub-OAuth-appen
     GITHUB_CLIENT_SECRET  Client secret från samma app (hemlig)
   OAuth-appens callback-URL: https://hoglidenkyrkan-sajt.pages.dev/api/callback */
const SCOPES = ['public_repo', 'repo'];

export async function onRequestGet({ env, request }) {
  if (!env.GITHUB_CLIENT_ID) return new Response('GITHUB_CLIENT_ID saknas i Cloudflare.', { status: 500 });
  const url = new URL(request.url);
  const scope = SCOPES.includes(url.searchParams.get('scope')) ? url.searchParams.get('scope') : 'public_repo';
  const state = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const gh = new URL('https://github.com/login/oauth/authorize');
  gh.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  gh.searchParams.set('redirect_uri', `${url.origin}/api/callback`);
  gh.searchParams.set('scope', scope);
  gh.searchParams.set('state', state);
  return new Response(null, {
    status: 302,
    headers: {
      location: gh.toString(),
      'set-cookie': `decap_oauth_state=${state}; Path=/api/callback; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
      'cache-control': 'no-store',
    },
  });
}
