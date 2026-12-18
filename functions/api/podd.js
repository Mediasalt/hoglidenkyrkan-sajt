/* /api/podd  GET: senaste poddavsnitten som JSON (cachas en timme) – så att nya avsnitt syns utan att sajten byggs om. */
import { parseRss } from '../../lib/podd.js';
export async function onRequestGet({ env, request }) {
  const rss = env.PODD_RSS || 'https://feed.pod.space/hoglidenkyrkanpodcast';
  try {
    const res = await fetch(rss, { cf: { cacheTtl: 3600, cacheEverything: true } });
    if (!res.ok) throw new Error(res.status);
    const avsnitt = parseRss(await res.text(), 20);
    return new Response(JSON.stringify({ avsnitt }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=1800' } });
  } catch (e) {
    return new Response(JSON.stringify({ fel: 'Kunde inte läsa podden just nu' }), { status: 502, headers: { 'content-type': 'application/json; charset=utf-8' } });
  }
}
