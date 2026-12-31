# Skapar en demo av redaktörsvyn (ingen inloggning, inget sparas) i dist-preview/admin/
import yaml, json, os, glob
R = os.path.join(os.path.dirname(__file__), '..')
cfg = yaml.safe_load(open(f'{R}/admin/config.yml'))
cfg['backend'] = {'name': 'test-repo'}
cfg['load_config_file'] = False
cfg['logo_url'] = '../img/logo.png'
CSS = open(f'{R}/admin/admin.css', encoding='utf-8').read().replace('/assets/fonts/', '../assets/fonts/')
def tree():
    t = {}
    files = glob.glob('data/*.json', root_dir=R) + glob.glob('content/**/*.json', recursive=True, root_dir=R)
    for p in files:
        content = open(os.path.join(R, p), encoding='utf-8').read()
        node = t
        parts = p.split('/')
        for part in parts[:-1]: node = node.setdefault(part, {})
        node[parts[-1]] = {'content': content}
    # bildbiblioteket
    node = t
    for part in 'src/static/img/uploads'.split('/'): node = node.setdefault(part, {})
    for img in sorted(os.listdir(f'{R}/src/static/img/uploads')):
        node[img] = {'content': ''}
    return t
SHIM = r'''<script>(function(){function mem(){var d={};return{getItem:function(k){return k in d?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}
['localStorage','sessionStorage'].forEach(function(n){try{window[n].setItem('__t','1');window[n].removeItem('__t')}catch(e){try{Object.defineProperty(window,n,{value:mem(),configurable:true})}catch(_){}}});})();</script>'''
html = f'''<!doctype html>
<html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Redigera webbplatsen – demo</title>
<meta name="claude:search" content="Demo av redaktörsvyn för Höglidenkyrkans webbplats: kalender, nyheter, sidor, medarbetare och inställningar i formulär. Inget sparas.">
<style>{CSS}</style>
<style>#demo{{position:fixed;left:0;right:0;bottom:0;z-index:9999;background:#e8b84a;color:#111;font:600 14px/1.4 system-ui,sans-serif;text-align:center;padding:8px}}</style>
</head><body>
<div id="demo">DEMO av redaktörsvyn – här sparas ingenting. På riktiga sajten loggar administratören in och ”Publicera” uppdaterar sajten.</div>
{SHIM}<script>window.CMS_MANUAL_INIT=true;window.repoFiles={json.dumps(tree(), ensure_ascii=False)};</script>
<script src="https://unpkg.com/decap-cms@3.3.3/dist/decap-cms.js"></script>
<script>{{try{{CMS.init({{config:{json.dumps(cfg, ensure_ascii=False)}}})}}catch(e){{document.body.insertAdjacentHTML('afterbegin','<p style="padding:2rem;font:16px system-ui">Demon kunde inte starta: '+String(e).replace(/</g,'&lt;')+'</p>')}}}}</script>
</body></html>'''
os.makedirs(f'{R}/dist-preview/admin', exist_ok=True)
open(f'{R}/dist-preview/admin/index.html', 'w', encoding='utf-8').write(html.replace('</script>', '</script>', ))
print('demo:', len(html), 'tecken')
