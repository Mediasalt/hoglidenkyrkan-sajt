/* Läser poddens RSS-flöde (används både vid bygget och av /api/podd). */
function decode(s = '') {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/\s+/g, ' ').trim();
}
function tag(xml, name) { const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`)); return m ? decode(m[1]) : ''; }
function parseRss(xml, max = 12) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, max).map(([, it]) => {
    const enc = it.match(/<enclosure[^>]*url="([^"]+)"/);
    const d = new Date(tag(it, 'pubDate'));
    return {
      titel: tag(it, 'title'),
      datum: isNaN(d) ? '' : d.toISOString().slice(0, 10),
      ljud: enc ? enc[1] : '',
      langd: tag(it, 'itunes:duration'),
      beskrivning: (tag(it, 'itunes:summary') || tag(it, 'description')).slice(0, 300),
      lank: tag(it, 'link'),
    };
  }).filter((a) => a.ljud);
}
module.exports = { parseRss };
