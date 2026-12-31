# Build the ZIP for the game-posting site ゲームメグリン (game.meguring.com): sumo-rpg/yokozuna-meguring.zip
# usage: python3 tools/build_meguring.py [plicy|embed]   (needs: pip install fonttools brotli)
#        'plicy' writes sumo-rpg/yokozuna-plicy.zip for PLiCy (plicy.net): same copy, its share links counted apart
#        'embed' adds embed.html and fonts/ to web/ and yokozuna-web.zip: the page 無料ゲームnet (game16.net) shows in a frame.
#        That site forbids usage logs without consent, so this page never logs, even on the live site
# Posted games may not talk to other servers there, so this copy carries its own fonts (subset, OFL) instead of
# Google Fonts. The usage log, the service worker and the update check already run only on the public site.
import os, re, runpy, shutil, sys, urllib.request, zipfile
from fontTools import subset
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));SITE=next((a for a in sys.argv[1:] if a in ('plicy','embed')),'meguring');OUT=os.path.join(ROOT,SITE)
CACHE=os.environ.get('FONT_CACHE') or os.path.join(ROOT,'.font-cache')
RAW='https://raw.githubusercontent.com/google/fonts/main/'
# css family, weight, path in google/fonts, latin only
FONTS=[('Yuji Boku',400,'ofl/yujiboku/YujiBoku-Regular.ttf',False),
       ('Shippori Mincho B1',600,'ofl/shipporiminchob1/ShipporiMinchoB1-SemiBold.ttf',False),
       ('Shippori Mincho B1',800,'ofl/shipporiminchob1/ShipporiMinchoB1-ExtraBold.ttf',False),
       ('Zen Kaku Gothic New',500,'ofl/zenkakugothicnew/ZenKakuGothicNew-Medium.ttf',False),
       ('Zen Kaku Gothic New',700,'ofl/zenkakugothicnew/ZenKakuGothicNew-Bold.ttf',False),
       ('Kaushan Script',400,'ofl/kaushanscript/KaushanScript-Regular.ttf',True)]
LICENSES=['ofl/yujiboku/OFL.txt','ofl/shipporiminchob1/OFL.txt','ofl/zenkakugothicnew/OFL.txt','ofl/kaushanscript/OFL.txt']

def fetch(path):
    dst=os.path.join(CACHE,path.replace('/','_'))
    if not os.path.exists(dst):
        os.makedirs(CACHE,exist_ok=True)
        with urllib.request.urlopen(RAW+path) as r:data=r.read()
        open(dst,'wb').write(data)
    return dst

sys.argv=sys.argv[:1];runpy.run_path(os.path.join(ROOT,'tools','build_web.py'))  # start from the public release: same game, art split into files
WEB=os.path.join(ROOT,'web')
html=open(os.path.join(WEB,'index.html'),encoding='utf-8').read()
ver=open(os.path.join(WEB,'version.txt')).read().strip()
assert html.count("'"+ver+"'")==1;html=html.replace("'"+ver+"'","'__BUILD__'")  # no update check there
html,n=re.subn(r'<link rel="manifest"[^>]*>\n?','',html);assert n==1,n
shutil.rmtree(OUT,ignore_errors=True);os.makedirs(os.path.join(OUT,'fonts'))

# every character the game shows, plus JIS level 1 kanji for ring names the player types
chars=set(html)|{chr(c) for c in range(0x20,0x7f)}
for f in ['en.js','en2.js']:chars|=set(open(os.path.join(ROOT,f),encoding='utf-8').read())
for hi in range(0x81,0x99):
    for lo in range(0x40,0xfd):
        try:chars.add(bytes([hi,lo]).decode('cp932'))
        except UnicodeDecodeError:pass
face=''
for fam,w,path,latin in FONTS:
    name=os.path.basename(path).replace('.ttf','.woff2')
    o=subset.Options();o.flavor='woff2';o.layout_features=['*']
    s=subset.Subsetter(o);s.populate(text=''.join(c for c in chars if not latin or ord(c)<0x250))
    font=subset.load_font(fetch(path),o);s.subset(font);subset.save_font(font,os.path.join(OUT,'fonts',name),o)
    face+=f'@font-face{{font-family:"{fam}";font-weight:{w};font-display:swap;src:url(fonts/{name}) format("woff2")}}\n'
for p in LICENSES:shutil.copy(fetch(p),os.path.join(OUT,'fonts',p.split('/')[1]+'-OFL.txt'))

html,n=re.subn(r'<link [^>]*https://fonts\.(?:googleapis|gstatic)\.com[^>]*>\n?','',html);assert n==3,n
html,n=re.subn(r"\{const l=document\.createElement\('link'\);l\.rel='stylesheet';l\.href='https://fonts\.googleapis\.com[^']*';document\.head\.append\(l\);\}",'',html);assert n==1,n
html=html.replace('<style>','<style>\n'+face,1)
html,n=re.subn(r'\?from=share','?from='+{'embed':'game16'}.get(SITE,SITE)+'_share',html);assert n>=2,n  # links shared from this copy are counted apart
assert 'fonts.g' not in html
assert html.count('const COPY=false')==1 and html.count('?from=copy')==1  # no automatic ホーム画面に追加; its link to the game's own page is counted per site
html=html.replace('const COPY=false','const COPY=true').replace('?from=copy','?from='+{'embed':'game16'}.get(SITE,SITE))
if SITE=='embed':
    LIVE=r"/(^|\.)yokozuna-sumo\.pages\.dev$/.test(location.hostname)"  # what switches on the log, the crash report and the service worker
    assert html.count(LIVE)==3;html=html.replace(LIVE,'false');assert 'test(location.hostname)' not in html
    html=html.replace('<title>','<meta name="robots" content="noindex">\n<title>',1)
    # Cloudflare Pages adds its Web Analytics script to the <body> tag of every page (workers-sdk, pages-shared/asset-server/handler.ts),
    # also when Cache-Control says no-transform. The tag is optional in HTML, so this page leaves it out and gets no script.
    # The Content-Security-Policy below is the second lock: the browser refuses every other host
    html,n=re.subn(r'</?body>\n?','',html);assert n==2,n
    hd=os.path.join(WEB,'_headers');h=open(hd).read()
    if '/embed\n' not in h:open(hd,'a').write(''.join(u+"\n  Content-Security-Policy: default-src 'self' 'unsafe-inline' data: blob:\n" for u in ['/embed','/embed.html']))
    open(os.path.join(WEB,'embed.html'),'w',encoding='utf-8').write(html)
    shutil.rmtree(os.path.join(WEB,'fonts'),ignore_errors=True);shutil.move(os.path.join(OUT,'fonts'),os.path.join(WEB,'fonts'));shutil.rmtree(OUT)
    OUT=WEB
else:open(os.path.join(OUT,'index.html'),'w',encoding='utf-8').write(html)
for f in [] if SITE=='embed' else ['faces.js','cast.js','bout.js','women.js','tani.js','en.js','en2.js','title.webp','favicon.png','apple-touch-icon.png']:shutil.copy(os.path.join(WEB,f),os.path.join(OUT,f))
for d in [] if SITE=='embed' else ['art','shots','bgm']:shutil.copytree(os.path.join(WEB,d),os.path.join(OUT,d))
z=os.path.join(ROOT,'yokozuna-'+{'embed':'web'}.get(SITE,SITE)+'.zip')
with zipfile.ZipFile(z,'w',zipfile.ZIP_DEFLATED) as zz:
    for dp,dn,fn in os.walk(OUT):
        for f in sorted(fn):full=os.path.join(dp,f);zz.write(full,os.path.relpath(full,OUT))
print('built',z,round(os.path.getsize(z)/1e6,1),'MB')
n=sum(len(f) for _,_,f in os.walk(OUT));pics=sum(f.endswith(('.jpg','.png','.webp')) for _,_,fs in os.walk(OUT) for f in fs)
assert n<=2000 and pics<=1200 and os.path.getsize(z)<350e6,(n,pics)  # limits of the site, 2026-12
print(n,'files,',pics,'pictures')
assert SITE!='plicy' or os.path.getsize(os.path.join(OUT,'index.html'))<500_000  # PLiCy: index.html under 500 KB
