# Build the public release folder sumo-rpg/web/ (upload this folder to any static host).
# usage: python3 tools/build_web.py [https://your-site.example/]   (site URL makes share previews work)
# live site: https://yokozuna-sumo.pages.dev/ (Cloudflare Pages; was yokozuna.j2prco.workers.dev)
import sys, shutil, json, os, zipfile
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));WEB=os.path.join(ROOT,'web')
# share previews (X, LINE, Facebook) need absolute URLs: default to the live site so a plain build never breaks them
site=(sys.argv[1].rstrip('/')+'/') if len(sys.argv)>1 else 'https://yokozuna-sumo.pages.dev/'
import runpy;runpy.run_path(os.path.join(ROOT,'tools','make_index.py'))  # index.html from game.html, with ?v= stamps
html=open(os.path.join(ROOT,'index.html'),encoding='utf-8').read()
html=html.replace('<meta name="claude:viewport-fit-sides" content="cover">\n','')
desc='序ノ口の新弟子から、稽古と本場所で番付を上げていく相撲育成RPG。めざすは綱を締めるその日。'
# what search engines show: the title says what the game is; share cards keep the short name
search_title='横綱への道｜スマホで遊べる無料の相撲育成RPG'
search_desc='無料・登録なしで遊べる相撲の育成RPG。新弟子として入門し、稽古と本場所で番付を上げて横綱をめざします。スマホのブラウザですぐ始められ、宿敵、タニマチ、結婚、引退と断髪式まで力士の一生を楽しめます。'
ld=json.dumps({'@context':'https://schema.org','@type':['VideoGame','WebApplication'],'name':'横綱への道','url':site,'image':site+'og-image.jpg','description':search_desc,
  'inLanguage':['ja','en'],'genre':['育成RPG','相撲'],'applicationCategory':'GameApplication','operatingSystem':'Any','gamePlatform':['Web browser','Android','iOS'],
  'playMode':'SinglePlayer','isAccessibleForFree':True,'offers':{'@type':'Offer','price':'0','priceCurrency':'JPY'}},ensure_ascii=False)
meta=f'''<title>{search_title}</title>
<meta name="description" content="{search_desc}">
<link rel="canonical" href="{site}">
<meta name="google-site-verification" content="z17QJyp1xmyEccBU_Hiio-HwZTtoqVluuuZvvcuE5KA">
<script type="application/ld+json">{ld}</script>
<meta name="theme-color" content="#0d1430">
<link rel="icon" type="image/png" href="favicon.png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="manifest" href="manifest.webmanifest">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="横綱への道">
<meta property="og:type" content="website">
<meta property="og:title" content="横綱への道">
<meta property="og:description" content="{desc}">
<meta property="og:image" content="{site}og-image.jpg?v=3">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
{f'<meta property="og:url" content="{site}">' if site else ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="横綱への道">
<meta name="twitter:description" content="{desc}">
<meta name="twitter:image" content="{site}og-image.jpg?v=3">'''
assert html.count('<title>横綱への道</title>')==1
html=html.replace('<title>横綱への道</title>',meta)
assert html.count('EN.tr(document.title)')==1;html=html.replace('EN.tr(document.title)',"EN.tr('横綱への道')")  # the English title is keyed by the short name
# without robots.txt and sitemap.xml the host answers those addresses with the game page
open(os.path.join(WEB,'robots.txt'),'w').write('User-agent: *\nAllow: /\n\nSitemap: '+site+'sitemap.xml\n')
open(os.path.join(WEB,'sitemap.xml'),'w').write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+''.join('<url><loc>'+site+p+'</loc></url>\n' for p in ['','guide','shikona/'])+'</urlset>\n')
# split the rikishi art into its own files: web/faces.js and web/cast.js keep only names and links, so the game starts after
# about 0.2 MB instead of 5 MB. The pictures (web/art/<hash>.webp|jpg) load in the background, the first ones needed first
import re, base64, hashlib
ART=os.path.join(WEB,'art');shutil.rmtree(ART,ignore_errors=True);os.makedirs(ART);split={}
def art(m):
    b=base64.b64decode(m[2]);n=hashlib.sha256(b).hexdigest()[:16]+{'jpeg':'.jpg','webp':'.webp','png':'.png'}[m[1]]
    open(os.path.join(ART,n),'wb').write(b);return '"art/'+n+'"'
for f in ['faces.js','cast.js','bout.js']:
    src=open(os.path.join(ROOT,f),encoding='utf-8').read();split[f],n=re.subn(r'"data:image/(jpeg|webp|png);base64,([A-Za-z0-9+/=]+)"',art,src)
    assert n and 'data:image' not in split[f],f
    html,k=re.subn(re.escape(f)+r'\?v=[0-9a-f]+',f+'?v='+hashlib.sha256(split[f].encode()).hexdigest()[:10],html);assert k==1,(f,k)
# version stamp: the game compares its BUILD with version.txt online and offers an update when they differ
assert html.count("'__BUILD__'")==1
ver=hashlib.sha256(html.encode('utf-8')).hexdigest()[:12];html=html.replace("'__BUILD__'","'"+ver+"'")
open(os.path.join(WEB,'version.txt'),'w').write(ver+'\n')
open(os.path.join(WEB,'index.html'),'w',encoding='utf-8').write(html)
for f in split:open(os.path.join(WEB,f),'w',encoding='utf-8').write(split[f])
for f in ['women.js','tani.js','en.js','en2.js','title.webp']:shutil.copy(os.path.join(ROOT,f),os.path.join(WEB,f))
shutil.copytree(os.path.join(ROOT,'shots'),os.path.join(WEB,'shots'),dirs_exist_ok=True)
shutil.copytree(os.path.join(ROOT,'bgm'),os.path.join(WEB,'bgm'),dirs_exist_ok=True)
# start_url carries ?from=pwa so home-screen / app launches are counted; the Android app (TWA) is set to ?from=android
json.dump({'id':'./','name':'横綱への道','short_name':'横綱への道','start_url':'./?from=pwa','scope':'./','display':'standalone','orientation':'portrait',
  'background_color':'#0d1430','theme_color':'#0d1430','lang':'ja','dir':'ltr','categories':['games','sports','entertainment'],
  'description':'新弟子として入門し、稽古と本場所で番付を上げて横綱をめざす相撲育成RPG。宿敵・タニマチ・恋と結婚・引退と断髪式まで。無料・登録なし。',
  'icons':[{'src':'icon-192.png','sizes':'192x192','type':'image/png','purpose':'any'},{'src':'icon-512.png','sizes':'512x512','type':'image/png','purpose':'any'},
           {'src':'icon-maskable-512.png','sizes':'512x512','type':'image/png','purpose':'maskable'}]},
  open(os.path.join(WEB,'manifest.webmanifest'),'w',encoding='utf-8'),ensure_ascii=False,indent=1)
# cache the big art files for a day on hosts that read _headers (Cloudflare Pages / Netlify)
open(os.path.join(WEB,'_headers'),'w').write('/*.js\n  Cache-Control: public, max-age=86400\n/*.png\n  Cache-Control: public, max-age=604800\n/art/*\n  Cache-Control: public, max-age=31536000, immutable\n/sw.js\n  Cache-Control: no-cache\n/version.txt\n  Cache-Control: no-store\n/bgm/*\n  Cache-Control: public, max-age=2592000\n')
for f in ['sw.js',os.path.join('.well-known','assetlinks.json'),'privacy.html','guide.html','og-image.jpg']:assert os.path.exists(os.path.join(WEB,f)),f+' is missing'
# 四股名メーカー: https://yokozuna-sumo.pages.dev/shikona/
runpy.run_path(os.path.join(ROOT,'shikona','build.py'))['build'](site,os.path.join(WEB,'shikona'))
z=os.path.join(ROOT,'yokozuna-web.zip')
with zipfile.ZipFile(z,'w',zipfile.ZIP_DEFLATED) as zz:
    for dp,dn,fn in os.walk(WEB):
        for f in sorted(fn):full=os.path.join(dp,f);zz.write(full,os.path.relpath(full,WEB))
print('built',WEB,'and',z,round(os.path.getsize(z)/1e6,1),'MB')
