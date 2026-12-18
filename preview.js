// Gör en förhandsvisningskopia av dist/ med relativa länkar (för att kunna visas utan egen domän).
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, 'dist'), OUT = path.join(__dirname, 'dist-preview');
fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(SRC, OUT, { recursive: true });
fs.rmSync(path.join(OUT, 'admin'), { recursive: true, force: true });
const banner = '<div style="background:#e8b84a;color:#111;font:600 14px/1.4 system-ui,sans-serif;text-align:center;padding:8px 12px">FÖRSLAG – förhandsvisning av ny webbplats för Höglidenkyrkan. Formulären skickar ingenting. <a href="__UP__admin/index.html" style="color:#111">Se redigeringsläget för administratören (demo) →</a></div>';
function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (f.endsWith('.html')) fix(p); } }
function fix(file) {
  const rel = path.relative(OUT, path.dirname(file));
  const up = rel ? rel.split(path.sep).map(() => '..').join('/') + '/' : '';
  const conv = (u) => {
    let [p, hash] = u.split('#');
    if (p === '' ) return u;
    p = p.replace(/^\//, '');
    if (p === '' || p.endsWith('/')) p += 'index.html';
    return up + p + (hash !== undefined ? '#' + hash : '');
  };
  let h = fs.readFileSync(file, 'utf8');
  h = h.replace(/(href|src)="(\/[^"\/][^"]*|\/)"/g, (m, a, u) => `${a}="${conv(u)}"`);
  h = h.replace(/(srcset|imagesrcset)="([^"]*)"/g, (m, a, v) => `${a}="${v.split(', ').map((x) => { const [u, w] = x.split(' '); return (u.startsWith('/') ? conv(u) : u) + (w ? ' ' + w : ''); }).join(', ')}"`);
  h = h.replace('<meta name="viewport"', '<meta name="robots" content="noindex">\n<meta name="claude:search" content="Förslag och förhandsvisning av en ny, snabbare webbplats för Höglidenkyrkan i Hudiksvall. Startsida, kalender med veckovisa händelser och filter, samt undersidor om verksamheten. Mörk och krämvit design med slab-serif-rubriker.">\n<meta name="viewport"');
  h = h.replace('<body>', '<body>\n<script>window.HK_PREVIEW=true</script>\n' + banner.replace('__UP__', up));
  fs.writeFileSync(file, h);
}
walk(OUT);
console.log('Förhandsvisning → dist-preview/');
