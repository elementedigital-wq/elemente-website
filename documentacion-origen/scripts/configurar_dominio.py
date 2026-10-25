#!/usr/bin/env python3
"""Configura canonical / OpenGraph URLs, robots.txt y sitemap.xml con un dominio confirmado.
Ejemplo: python scripts/configurar_dominio.py https://www.tudominio.com
"""
from pathlib import Path
from urllib.parse import urlparse
from xml.sax.saxutils import escape
import html,sys,re
if len(sys.argv)!=2:
    raise SystemExit('Uso: python scripts/configurar_dominio.py https://dominio-confirmado.com')
base=sys.argv[1].strip().rstrip('/')
p=urlparse(base)
if p.scheme!='https' or not p.netloc or p.username or p.password or p.path or p.query or p.fragment:
    raise SystemExit('Usa un dominio HTTPS definitivo válido, sin rutas ni parámetros.')
root=Path(__file__).resolve().parent.parent
paths=sorted(f.relative_to(root).as_posix() for f in root.rglob('*.html') if f.name!='404.html')
for path in paths:
    file=root/path;src=file.read_text(encoding='utf-8')
    url=base+('/' if path=='index.html' else '/'+path)
    additions=f'<link rel="canonical" href="{html.escape(url,quote=True)}">\n<meta property="og:url" content="{html.escape(url,quote=True)}">'
    src=re.sub(r'<link rel="canonical" href="[^"]*">\n?<meta property="og:url" content="[^"]*">\n?','',src)
    src=re.sub(r'<meta property="og:image"[^>]*>','',src)
    src=src.replace('</head>',f'<meta property="og:image" content="{html.escape(base,quote=True)}/assets/images/vision-1280.webp">\n</head>')
    src=src.replace('<meta name="robots" content="index,follow">','<meta name="robots" content="index,follow">\n'+additions,1)
    file.write_text(src,encoding='utf-8')
entries='\n'.join('  <url><loc>'+escape(base+('/' if s=='index.html' else '/'+s))+'</loc></url>' for s in paths)
(root/'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+entries+'\n</urlset>\n',encoding='utf-8')
(root/'robots.txt').write_text('User-agent: *\nAllow: /\nSitemap: '+base+'/sitemap.xml\n',encoding='utf-8')
print(f'SEO configurado para {base}: {len(paths)} URLs, canonical y sitemap.xml.')
