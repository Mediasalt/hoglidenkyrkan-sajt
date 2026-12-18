/* Liten Worker som en gång per dag ber sajten skicka schemalagda mejl (påminnelser, packlistor) och rensa gamla anmälningar. */
export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(fetch(`${env.SITE_URL}/api/utskick`, { method: 'POST', headers: { 'x-cron-secret': env.CRON_SECRET } })
      .then(async (r) => console.log('utskick', r.status, await r.text())));
  },
};
