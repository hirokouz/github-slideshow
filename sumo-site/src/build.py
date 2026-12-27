#!/usr/bin/env python3
"""相撲あそび帖 — 静的サイトの生成。 使い方: python3 build.py [公開URL]  → ../dist/ と ../sumo-asobi.zip"""
import json,html,os,shutil,sys,zipfile,datetime
H=os.path.dirname(os.path.abspath(__file__));OUT=os.path.join(H,'..','dist')
BASE=(sys.argv[1] if len(sys.argv)>1 else 'https://sumo-asobi.pages.dev').rstrip('/')
GAME='https://yokozuna-sumo.pages.dev/?from=sumoasobi_'
SITE='相撲あそび帖';UPD='2026-12-27'
K=json.load(open(os.path.join(H,'kimarite.json'),encoding='utf-8'))
css=open(os.path.join(H,'style.css'),encoding='utf-8').read()
e=html.escape
FONT='<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Kaisei+Tokumin:wght@800&family=Zen+Kaku+Gothic+New:wght@400;700&display=swap">'
NAV=[('shikona','四股名<br>メーカー','f1'),('kyuryo','力士の<br>給料','f2'),('kimarite','決まり手<br>82','f3'),('banzuke','番付の<br>しくみ','f4')]
def game(key,head,body):
    return f'''<a class="game" href="{GAME}{key}"><img src="/img/game.webp" width="900" height="600" alt="相撲育成ゲーム「横綱への道」の力士たち" loading="lazy"><div><b>{head}</b><p>{body}</p><span>「横綱への道」を無料で遊ぶ</span><em>このサイトの運営者が作ったゲームです。登録なし、ブラウザですぐ遊べます。</em></div></a>'''
def src(items):
    return '<section class="src"><b>出典・参考</b><ul>'+''.join(f'<li><a href="{u}" rel="noopener">{e(t)}</a></li>' for t,u in items)+f'</ul><p>確認日：2026年12月27日。当サイトは日本相撲協会とは関係のない個人運営のサイトです。</p></section>'
def page(slug,title,desc,body,js='',crumb=None):
    url=BASE+'/'+(slug+'/' if slug else '')
    ld=[{"@context":"https://schema.org","@type":"WebSite","name":SITE,"url":BASE+'/'}] if not slug else [{"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":SITE,"item":BASE+'/'},{"@type":"ListItem","position":2,"name":crumb or title,"item":url}]}]
    nav=''.join(f'<a class="{c}" href="/{s}/"{" aria-current=page" if s==slug else ""}><i></i><span>{n}</span></a>' for s,n,c in NAV)
    og=f'{BASE}/img/og-{slug or "home"}.jpg'
    t=title if not slug else f'{title}｜{SITE}'
    return f'''<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(t)}</title><meta name="description" content="{e(desc)}"><link rel="canonical" href="{url}">
<meta property="og:type" content="website"><meta property="og:site_name" content="{SITE}"><meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}"><meta property="og:url" content="{url}"><meta property="og:image" content="{og}"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#43245f"><link rel="icon" href="/favicon.svg" type="image/svg+xml">{FONT}<link rel="stylesheet" href="/style.css">
<script type="application/ld+json">{json.dumps(ld,ensure_ascii=False)}</script></head><body>
<header class="top"><div class="w"><a class="brand" href="/">{SITE}</a><a class="play" href="{GAME}head">無料ゲームで遊ぶ</a></div></header><div class="drape"></div>
<nav class="fusa" aria-label="メニュー">{nav}</nav>
<main class="w">{body}</main>
<footer><div class="w"><a href="/">トップ</a><a href="/hatsubasho/">初場所2027</a><a href="/about/">このサイトについて</a><a href="{GAME}foot">横綱への道</a><p>{SITE}　最終更新 {UPD.replace("-","/")}</p></div></footer>
{f"<script>{js}</script>" if js else ""}</body></html>'''
P={}
KYO=('日本相撲協会「懸賞について」','https://www.sumo.or.jp/IrohaOther/kensho/')
SCH=('日本相撲協会「年間日程表」','https://www.sumo.or.jp/Admission/schedule/')
NIK=('日刊スポーツ「2027年から幕内優勝賞金は倍増の2000万円に」','https://home.kingsoft.jp/news/sports/nikkansports/202612200001411.html')
OZU=('ozumo.jp「力士の給料はいくら？」（場所手当の額）','https://ozumo.jp/rikishi-kyuryo/')
GUI=('大相撲のはてなに効く！観戦ガイド「大相撲の番付と階級」（人数、番付編成要領の引用）','https://sumo-guide.com/type-of-banzuke')
KIM=('日本相撲協会「決まり手八十二手」','https://www.sumo.or.jp/Kimarite/show/')
TIM=('日本相撲協会「令和九年一月場所 土俵上のタイムスケジュール」','https://www.sumo.or.jp/Watching/guide/tokyo/schedule/639/')
BASHO=[('初場所（一月）','2027-01-10','2027-01-24','両国国技館（東京）','12/21（発表済み）'),('春場所（三月）','2027-03-14','2027-03-28','エディオンアリーナ大阪','3/1（月）'),('夏場所（五月）','2027-05-09','2027-05-23','両国国技館（東京）','4/26（月）'),('名古屋場所（七月）','2027-07-11','2027-07-25','IGアリーナ（愛知）','6/28（月）'),('秋場所（九月）','2027-09-12','2027-09-26','両国国技館（東京）','8/30（月）'),('九州場所（十一月）','2027-11-14','2027-11-28','福岡国際センター','11/1（月）')]
md=lambda s:f'{int(s[5:7])}/{int(s[8:])}'
CD='''(function(){var B=%s,el=document.getElementById('next');if(!el)return;var j=new Date(Date.now()+9*36e5),t=Date.UTC(j.getUTCFullYear(),j.getUTCMonth(),j.getUTCDate());
for(var i=0;i<B.length;i++){var s=Date.parse(B[i][1]),z=Date.parse(B[i][2]);if(t<=z){var d=Math.round((s-t)/864e5);el.querySelector('b').textContent=d>0?B[i][0]+'まで あと'+d+'日':B[i][0]+' '+(d===0?'初日':t===z?'千秋楽':(1-d)+'日目');el.querySelector('p').textContent=B[i][3]+'　'+B[i][1].slice(5).replace('-','/').replace(/^0/,'')+'〜'+B[i][2].slice(5).replace('-','/').replace(/^0/,'');return}}el.hidden=true})();'''%json.dumps([b[:4] for b in BASHO],ensure_ascii=False)

# ---------- トップ
P['']=page('','相撲あそび帖｜四股名メーカー・力士の給料・決まり手82手','自分の四股名を作る、横綱の年収を計算する、決まり手82手をクイズで覚える。初場所がもっと楽しくなる、相撲で遊ぶ無料サイトです。',f'''
<h1>相撲を、見るだけじゃなく遊ぶ。</h1><p class="lead">四股名を名乗って、番付を上がったつもりで給料を数えて、決まり手を覚える。テレビの前で遊べる相撲の小道具をそろえました。</p>
<a class="next" id="next" href="/hatsubasho/" style="display:block;text-decoration:none;color:inherit"><b>初場所 1月10日（日）初日</b><p class="mut">両国国技館　1/10〜1/24</p></a>
<ul class="idx">
<li class="f1"><a href="/shikona/"><i></i><div><b>四股名メーカー</b><span>出身地と取り口を選ぶと、あなたの四股名がのぼりになります。</span></div></a></li>
<li class="f2"><a href="/kyuryo/"><i></i><div><b>力士の給料シミュレーター</b><span>2027年初場所からの新しい月給で、番付ごとの年収を計算。</span></div></a></li>
<li class="f3"><a href="/kimarite/"><i></i><div><b>決まり手82手の図鑑とクイズ</b><span>全部の技を短い説明つきで検索。5問クイズもあります。</span></div></a></li>
<li class="f4"><a href="/banzuke/"><i></i><div><b>番付のしくみ</b><span>序ノ口から横綱まで、人数と暮らしの違いを段ごとに。</span></div></a></li></ul>
{game('home','序ノ口から、自分の力士で横綱へ。','稽古で育て、本場所で勝ち越し、番付を上げていく育成RPGです。')}''',CD)

# ---------- 四股名
PREF=[l.split(' ') for l in '''北海道 十勝,とかち,十勝地方 北,きた,北の大地
青森 津軽,つがる,津軽地方 岩木,いわき,岩木山
岩手 南部,なんぶ,旧南部藩 岩手,いわて,岩手山
宮城 青葉,あおば,仙台の青葉城 蔵王,ざおう,蔵王連峰
秋田 鳥海,ちょうかい,鳥海山 雄物,おもの,雄物川
山形 最上,もがみ,最上川 月山,がっさん,月山
福島 磐梯,ばんだい,磐梯山 会津,あいづ,会津地方
茨城 筑波,つくば,筑波山 常陸,ひたち,旧国名の常陸
栃木 男体,なんたい,男体山 下野,しもつけ,旧国名の下野
群馬 赤城,あかぎ,赤城山 榛名,はるな,榛名山
埼玉 武蔵,むさし,旧国名の武蔵 秩父,ちちぶ,秩父地方
千葉 上総,かずさ,旧国名の上総 房州,ぼうしゅう,房州（安房）
東京 隅田,すみだ,隅田川 江戸,えど,江戸の町
神奈川 相模,さがみ,旧国名の相模 箱根,はこね,箱根の山
新潟 越後,えちご,旧国名の越後 佐渡,さど,佐渡島
富山 立山,たてやま,立山連峰 越中,えっちゅう,旧国名の越中
石川 加賀,かが,旧国名の加賀 能登,のと,能登半島
福井 若狭,わかさ,旧国名の若狭 越前,えちぜん,旧国名の越前
山梨 甲斐,かい,旧国名の甲斐 甲州,こうしゅう,甲斐の別名の甲州
長野 信濃,しなの,旧国名の信濃 浅間,あさま,浅間山
岐阜 飛騨,ひだ,旧国名の飛騨 美濃,みの,旧国名の美濃
静岡 駿河,するが,旧国名の駿河 伊豆,いず,伊豆半島
愛知 尾張,おわり,旧国名の尾張 三河,みかわ,旧国名の三河
三重 伊勢,いせ,旧国名の伊勢 鈴鹿,すずか,鈴鹿の山
滋賀 近江,おうみ,旧国名の近江 伊吹,いぶき,伊吹山
京都 愛宕,あたご,愛宕山 丹波,たんば,旧国名の丹波
大阪 浪速,なにわ,大阪の古い呼び名の浪速 和泉,いずみ,旧国名の和泉
兵庫 播磨,はりま,旧国名の播磨 淡路,あわじ,淡路島
奈良 大和,やまと,旧国名の大和 吉野,よしの,吉野の山
和歌山 紀州,きしゅう,紀伊の別名の紀州 熊野,くまの,熊野の山
鳥取 因幡,いなば,旧国名の因幡 伯耆,ほうき,旧国名の伯耆
島根 出雲,いずも,旧国名の出雲 石見,いわみ,旧国名の石見
岡山 備前,びぜん,旧国名の備前 吉備,きび,古い国の名前の吉備
広島 安芸,あき,旧国名の安芸 備後,びんご,旧国名の備後
山口 長州,ちょうしゅう,長門の別名の長州 周防,すおう,旧国名の周防
徳島 阿波,あわ,旧国名の阿波 鳴門,なると,鳴門の渦潮
香川 讃岐,さぬき,旧国名の讃岐 屋島,やしま,屋島
愛媛 伊予,いよ,旧国名の伊予 石鎚,いしづち,石鎚山
高知 土佐,とさ,旧国名の土佐 四万十,しまんと,四万十川
福岡 筑紫,つくし,九州北部の古い呼び名の筑紫 玄海,げんかい,玄界灘
佐賀 肥前,ひぜん,旧国名の肥前 有明,ありあけ,有明海
長崎 雲仙,うんぜん,雲仙岳 壱岐,いき,壱岐の島
熊本 阿蘇,あそ,阿蘇山 肥後,ひご,旧国名の肥後
大分 豊後,ぶんご,旧国名の豊後 由布,ゆふ,由布岳
宮崎 日向,ひゅうが,旧国名の日向 高千穂,たかちほ,高千穂
鹿児島 薩摩,さつま,旧国名の薩摩 大隅,おおすみ,旧国名の大隅
沖縄 琉球,りゅうきゅう,琉球 首里,しゅり,首里
海外・ひみつ 大空,おおぞら,どこまでも続く大空 荒波,あらなみ,海を越える荒波'''.split('\n')]
assert len(PREF)==48
PJ=[[p[0]]+[x.split(',') for x in p[1:]] for p in PREF]
STY=[['押し相撲',[['嵐','あらし','吹き荒れる押し'],['風','かぜ','止まらない出足'],['龍','りゅう','天へ昇る勢い']]],['四つ相撲',[['山','やま','どっしり動かない構え'],['海','うみ','相手を包む懐の深さ'],['富士','ふじ','日本一の山']]],['技で勝つ',[['錦','にしき','あざやかな技の彩り'],['光','ひかり','一瞬のひらめき'],['桜','ざくら','土俵に咲く華']]],['大きな体',[['鵬','ほう','伝説の大きな鳥'],['岳','だけ','そびえる峰'],['灘','なだ','荒々しい海']]]]
WISH=[['豪','ごう','豪快さ'],['大','だい','器の大きさ'],['勝','かつ','白星への願い'],['千代','ちよ','長く栄える願い'],['隼','はや','立ち合いの速さ'],['輝','かがやき','輝く未来']]
JS_SK='''var P=%s,S=%s,W=%s,$=function(i){return document.getElementById(i)},cur=null;
P.forEach(function(p,i){$('pf').add(new Option(p[0],i))});
S.forEach(function(s,i){var b=document.createElement('button');b.type='button';b.textContent=s[0];b.setAttribute('aria-pressed',i===0);b.onclick=function(){sty=i;[].forEach.call($('st').children,function(x,k){x.setAttribute('aria-pressed',k===i)})};$('st').append(b)});var sty=0;
function make(c){var p=P[c[0]],s=S[c[1]],pl=p[1+c[2]],sf=s[1][c[3]],w=W[c[5]],n,y,m;
if(c[4]===1){n=pl[0]+'ノ'+sf[0];y=pl[1]+'の'+sf[1].replace(/^ざ/,'さ').replace(/^だけ/,'たけ')}else if(c[4]===2){n=w[0]+sf[0];y=w[1]+sf[1]}else{n=pl[0]+sf[0];y=pl[1]+sf[1]}
m=(c[4]===2?'「'+w[0]+'」は'+w[2]+'。':'「'+pl[0]+'」は'+pl[2]+'から。')+'「'+sf[0]+'」は'+sf[2]+'を表します。';return{n:n,y:y,m:m,c:c}}
function r(n){return Math.floor(Math.random()*n)}
function show(c,push){cur=make(c);$('nm').textContent=cur.n;$('yo').textContent=cur.y;$('im').textContent=cur.m;var L=cur.n.length;$('flag').className='flag'+(L>=6?' l6':L===5?' l5':'');$('res').hidden=false;$('go').textContent='もう一度つくる';$('msg').textContent='';if(push)try{history.replaceState(null,'','?k='+c.join('-'))}catch(e){}}
$('go').onclick=function(){var c,i=0;do{c=[+$('pf').value,sty,r(2),r(3),r(3),r(W.length)]}while(cur&&make(c).n===cur.n&&++i<20);show(c,true);if(window.innerWidth<700)$('res').scrollIntoView({block:'nearest'})};
var q=/^(\\d+)-(\\d)-(\\d)-(\\d)-(\\d)-(\\d)$/.exec(new URLSearchParams(location.search).get('k')||'');
if(q){var c=q.slice(1).map(Number);if(c[0]<P.length&&c[1]<4&&c[2]<2&&c[3]<3&&c[4]<3&&c[5]<W.length){$('pf').value=c[0];$('st').children[c[1]].click();show(c)}}
if(!cur){$('pf').value=12;show([12,1,0,1,1,0])}
function link(){return location.origin+location.pathname+'?k='+cur.c.join('-')}
async function img(){await document.fonts.load('800 100px "Kaisei Tokumin"',cur.n);var v=document.createElement('canvas');v.width=1080;v.height=1350;var x=v.getContext('2d');x.fillStyle='#43245f';x.fillRect(0,0,1080,1350);x.fillStyle='#17715a';x.fillRect(330,70,420,1040);x.fillStyle='#a37d3c';x.fillRect(306,40,24,1100);
var a=Array.from(cur.n),s=Math.min(270,940/a.length);x.fillStyle='#fff';x.textAlign='center';x.textBaseline='middle';x.font='800 '+s*.94+'px "Kaisei Tokumin",serif';a.forEach(function(ch,i){x.fillText(ch,540,590+(i-(a.length-1)/2)*s)});
x.font='700 46px "Zen Kaku Gothic New",sans-serif';x.fillText('わたしの四股名は「'+cur.y+'」',540,1205);x.fillStyle='#f0c75e';x.font='700 34px "Zen Kaku Gothic New",sans-serif';x.fillText('相撲あそび帖　四股名メーカー',540,1282);return new Promise(function(f){v.toBlob(f,'image/jpeg',.9)})}
$('sh').onclick=async function(){var t='わたしの四股名は「'+cur.n+'（'+cur.y+'）」。あなたの四股名は？';try{if(navigator.share){var d={text:t+' '+link()},b=await img(),f=new File([b],'shikona.jpg',{type:'image/jpeg'});if(navigator.canShare&&navigator.canShare({files:[f]}))d.files=[f];await navigator.share(d)}else{await navigator.clipboard.writeText(t+' '+link());$('msg').textContent='文章とリンクをコピーしました。'}}catch(e){if(e.name!=='AbortError')$('msg').textContent='共有できませんでした。画像の保存をお試しください。'}};
$('sv').onclick=async function(){var b=await img(),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='shikona.jpg';a.click();setTimeout(function(){URL.revokeObjectURL(a.href)},5e3)};
$('cp').onclick=function(){if(navigator.clipboard)navigator.clipboard.writeText(cur.n).catch(function(){})};'''%tuple(json.dumps(x,ensure_ascii=False) for x in (PJ,STY,WISH))
P['shikona']=page('shikona','四股名メーカー｜出身地と取り口で自分の四股名を作る','出身地と取り口を選ぶだけで、自分だけの四股名が作れる無料ツール。47都道府県の山や川、旧国名から名づけ、読み方と意味も出ます。画像で保存もできます。',f'''
<h1>四股名メーカー</h1><p class="lead">出身地と取り口を選ぶと、ふるさとの山や川、昔の国の名前からあなたの四股名を作ります。</p>
<div class="tool" style="--c:var(--ao)"><div id="res"><div class="nob"><div class="flag" id="flag"><strong id="nm">隅田ノ海</strong></div><div class="t"><p class="y" id="yo">すみだのうみ</p><p class="m" id="im">「隅田」は隅田川から。「海」は相手を包む懐の深さを表します。</p></div></div>
<div class="btns"><button class="btn" id="sh" type="button">四股名を送る</button><button class="btn" id="sv" type="button">画像を保存</button></div><p class="mut" id="msg" role="status" style="margin:8px 0 0"></p></div>
<label for="pf" style="margin-top:20px">出身地</label><select id="pf"></select><span class="lb">取り口</span><div class="chips" id="st"></div>
<div class="btns"><button class="btn main" id="go" type="button">四股名をつくる</button></div></div>
<a class="game" id="cp" href="{GAME}shikona"><img src="/img/game.webp" width="900" height="600" alt="相撲育成ゲーム「横綱への道」の力士たち" loading="lazy"><div><b>その四股名で入門しませんか。</b><p>押すと四股名がコピーされます。ゲームの入門届に貼りつければ、その名前の力士を育てられます（6文字まで）。</p><span>「横綱への道」を無料で遊ぶ</span><em>このサイトの運営者が作ったゲームです。登録なし、ブラウザですぐ遊べます。</em></div></a>
<h2>本物の四股名はどう決まる？</h2><p>四股名に全員共通の決め方はなく、師匠や部屋の考えが大きく関わります。よくある手がかりは3つです。</p>
<h3>部屋や師匠にゆかりの字</h3><p>同じ部屋の力士が同じ字を分け合うことがあります。九重部屋の「千代」は、元横綱・千代の富士の先代師匠から始まった習わしです。</p>
<h3>ふるさと</h3><p>出身地の山や川、地方の名前を入れる方法です。元横綱・北勝海は北海道の十勝地方の出身で、「北十勝」や「十勝海」も候補でした。「十勝」が10勝と紛らわしいという理由で見送られたそうです。</p>
<h3>出世での改名</h3><p>四股名は途中で変えられます。北勝海も、もとは本名の「保志」で土俵に上がり、大関昇進を機に改名しました。</p>
<p class="mut">このツールは遊びのためのもので、実在の力士の四股名と偶然同じになることがあります。</p>
{src([('現代ビジネス「大相撲力士の『しこ名』がどのように決まるか知っていますか？」','https://gendai.media/articles/-/162039')])}''',JS_SK,'四股名メーカー')

# ---------- 給料
R=[['横綱',300,330,1],['大関',250,275,1],['関脇・小結',180,200,1],['前頭',140,155,1],['十両',110,120,1],['幕下',16.5,18,0],['三段目',11,12,0],['序二段',8.8,9.5,0],['序ノ口',7.7,8.2,0]]
Y=[['幕内',1000,2000],['十両',200,300],['幕下',50,70],['三段目',30,50],['序二段',20,30],['序ノ口',10,20]]
f=lambda v:(f'{int(v)}万円' if v==int(v) else f'{int(v)}万{int(round((v-int(v))*10000)):,}円')
JS_KY='''var R=%s,Y=%s,$=function(i){return document.getElementById(i)},yi=[0,0,0,0,1,2,3,4,5];
R.forEach(function(r,i){$('rk').add(new Option(r[0],i))});$('rk').value=3;
function m(v){v=Math.round(v*1e4);var o=Math.floor(v/1e8),a=Math.floor(v%%1e8/1e4),b=v%%1e4;return(o?o+'億':'')+(a?a.toLocaleString()+'万':'')+(b?b.toLocaleString():'')+'円'}
function go(){var i=+$('rk').value,r=R[i],k=i<4,ks=k?Math.min(3000,Math.max(0,Math.floor(+$('ks').value)||0)):0,yu=+$('yu').value,a=r[3]?r[2]*12:r[2]*6,p=Y[yi[i]][2]*yu,t=a+ks*6+p;$('kw').hidden=!k;$('tot').textContent=m(t);
var L=[[r[3]?'月給 '+m(r[2])+'×12か月':'場所手当 '+m(r[2])+'×6場所',a]];if(ks)L.push(['懸賞金 6万円×'+ks+'本',ks*6]);if(yu)L.push([Y[yi[i]][0]+'優勝 '+m(Y[yi[i]][2])+'×'+yu+'回',p]);
$('br').replaceChildren.apply($('br'),L.map(function(x){var l=document.createElement('li'),s=document.createElement('span'),b=document.createElement('b');s.textContent=x[0];b.textContent=m(x[1]);l.append(s,b);return l}))}
['rk','ks','yu'].forEach(function(i){$(i).addEventListener('input',go)});go();'''%(json.dumps(R,ensure_ascii=False),json.dumps(Y,ensure_ascii=False))
rows=''.join(f'<tr><th>{r[0]}</th><td class="n">{f(r[1])}</td><td class="n"><b>{f(r[2])}</b></td></tr>' for r in R[:5])
rows2=''.join(f'<tr><th>{r[0]}</th><td class="n">{f(r[1])}</td><td class="n"><b>{f(r[2])}</b></td></tr>' for r in R[5:])
rows3=''.join(f'<tr><th>{y[0]}</th><td class="n">{y[1]:,}万円</td><td class="n"><b>{y[2]:,}万円</b></td></tr>' for y in Y)
P['kyuryo']=page('kyuryo','力士の給料はいくら？2027年の新しい月給で年収を計算','横綱は月330万円、十両は月120万円。2027年初場所から上がった力士の月給・場所手当・優勝賞金を一覧にし、番付と懸賞金から年収を計算できます。',f'''
<h1>力士の給料はいくら？</h1><p class="lead">2027年の初場所から、横綱の月給は330万円、十両は120万円に上がります。番付を選ぶと、1年分の収入の目安が出ます。</p>
<div class="tool" style="--c:var(--aka)"><label for="rk">番付</label><select id="rk"></select><div id="kw"><label for="ks">1年で受け取る懸賞の本数</label><input type="number" id="ks" inputmode="numeric" min="0" max="3000" value="20"></div>
<label for="yu">1年の優勝回数</label><select id="yu"><option value="0">0回</option><option value="1">1回</option><option value="2">2回</option><option value="3">3回</option><option value="6">6回（全場所）</option></select>
<span class="lb" style="margin-top:20px">1年の収入の目安（税引き前）</span><p class="sum" id="tot" aria-live="polite">1,980万円</p><ul class="brk" id="br"></ul>
<p class="mut" style="margin:12px 0 0">1年ずっと同じ番付にいた場合の計算です。力士褒賞金、三賞、金星、勝ち越し金などは含みません。</p></div>
<h2>給料が出るのは十両から</h2><p>毎月の給料があるのは、十両以上の「関取」だけです。幕下から下は月給がなく、年6回の本場所ごとに場所手当が出ます。十両の年収は月給だけで1,440万円、幕下は場所手当だけなら108万円で、番付1枚の差で収入が大きく変わります。</p>
<div class="tw"><table><thead><tr><th>関取の月給</th><th class="n">2026年まで</th><th class="n">2027年初場所から</th></tr></thead><tbody>{rows}</tbody></table></div>
<div class="tw"><table><thead><tr><th>場所手当（1場所）</th><th class="n">2026年まで</th><th class="n">2027年から</th></tr></thead><tbody>{rows2}</tbody></table></div>
<h2>幕内の優勝賞金は2倍の2,000万円に</h2><p>2027年初場所から、優勝賞金もすべての段で上がります。殊勲賞・敢闘賞・技能賞の三賞は、それぞれ200万円から300万円になります。</p>
<div class="tw"><table><thead><tr><th>優勝賞金（1回）</th><th class="n">2026年まで</th><th class="n">2027年初場所から</th></tr></thead><tbody>{rows3}</tbody></table></div>
<h2>懸賞金は1本7万円、力士の受け取りは6万円</h2><p>取組の前に土俵を回る旗が懸賞です。1本は7万円（税込）で、勝った力士の獲得金額は6万円、残り1万円は取組表への掲載や場内放送の手数料です。懸けられるのは幕内の取組だけです。</p>
{game('kyuryo','序ノ口から始めて、関取の暮らしへ。','稽古と本場所をくり返し、給料の出ない段から十両を目指す育成RPGです。')}
{src([NIK,OZU,KYO])}<p class="mut">月給と場所手当の額は報道などをもとにしたもので、場所手当の額は二次情報です。</p>''',JS_KY,'力士の給料')

# ---------- 決まり手
FLAT=[[n,y,d,g] for g,L in K.items() for n,y,d in L];assert len(FLAT)==82
GD={'基本技':'突く、押す、寄る。相撲の土台になる技。','投げ手':'腕や腰を使って投げる技。','掛け手':'足を掛ける、取る、払う技。','反り手':'体を後ろへ反らせて倒す、めったに見られない技。','捻り手':'相手をひねって倒す技。','特殊技':'はたく、吊る、後ろへ回るなど、ほかに入らない技。'}
secs=''.join(f'<section data-g="{g}"><h3>{g}（{len(L)}手）</h3><p class="mut" style="margin:0">{GD[g]}</p><ul class="kl">'+''.join(f'<li data-s="{n}{y}"><b>{n}</b><em>{y if y!=n else ""}</em><p>{d}</p></li>' for n,y,d in L)+'</ul></section>' for g,L in K.items())
JS_KM='''var F=%s,$=function(i){return document.getElementById(i)},g='';
function flt(){var q=$('q').value.trim().replace(/[ァ-ヶ]/g,function(c){return String.fromCharCode(c.charCodeAt(0)-96)}),n=0;document.querySelectorAll('section[data-g]').forEach(function(s){var a=0;s.querySelectorAll('li').forEach(function(l){var o=(!g||s.dataset.g===g)&&(!q||l.dataset.s.indexOf(q)>=0);l.hidden=!o;if(o)a++});s.hidden=!a;n+=a});$('cnt').textContent=n?n+'手を表示中':'見つかりません。ひらがなでも探せます。'}
$('q').addEventListener('input',flt);['すべて'].concat(%s).forEach(function(t,i){var b=document.createElement('button');b.type='button';b.textContent=t;b.setAttribute('aria-pressed',i===0);b.onclick=function(){g=i?t:'';[].forEach.call($('gs').children,function(x){x.setAttribute('aria-pressed',x===b)});flt()};$('gs').append(b)});
var no,pt,u;function shuf(a){for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1)),t=a[i];a[i]=a[j];a[j]=t}return a}
function start(){no=0;pt=0;u=shuf(F.slice()).slice(0,5);ask()}
function ask(){var c=u[no],o=shuf([c].concat(shuf(F.filter(function(x){return x[3]===c[3]&&x!==c})).slice(0,2)));$('qn').textContent='第'+(no+1)+'問 / 5問';$('qt').textContent=c[2].replace(/別名.*/,'').replace(/投網を打つ姿にたとえた名前。|徳利を持つ形から。|体が割れたように離れることから。/,'');$('qa').replaceChildren.apply($('qa'),o.map(function(x){var b=document.createElement('button');b.type='button';b.textContent=x[0]+(x[0]===x[1]?'':'（'+x[1]+'）');b.onclick=function(){[].forEach.call($('qa').children,function(k,i){k.disabled=true;if(o[i]===c)k.className='ok'});if(x===c)pt++;else b.className='ng';$('qr').textContent=x===c?'白星！':'黒星。正解は「'+c[0]+'」。';$('nx').hidden=false;$('nx').textContent=no<4?'次の一番へ':'結果を見る'};return b}));$('qr').textContent='';$('nx').hidden=true}
$('nx').onclick=function(){if(no<0){start();return}if(++no<5)return ask();$('qn').textContent='結果';$('qt').textContent=pt+'勝'+(5-pt)+'敗。'+(pt===5?'全勝優勝です！':pt>=3?'勝ち越しです。':'負け越し。下の図鑑で稽古しましょう。');$('qa').replaceChildren();$('qr').textContent='';$('nx').textContent='もう一度挑戦する';no=-1};start();'''%(json.dumps(FLAT,ensure_ascii=False),json.dumps(list(K),ensure_ascii=False))
P['kimarite']=page('kimarite','相撲の決まり手82手 一覧｜読み方と短い説明・クイズつき','相撲の決まり手82手を、読み方と短い説明つきで一覧にしました。名前で検索、6つの分類で絞り込み、5問クイズで腕試し。よく出る決まり手の割合も紹介。',f'''
<h1>相撲の決まり手82手</h1><p class="lead">日本相撲協会が定める決まり手は82手。テレビで聞いた技をすぐ探せる図鑑と、5問のクイズです。</p>
<div class="tool" style="--c:var(--maku)"><span class="lb" id="qn">第1問 / 5問</span><p id="qt" style="font-size:17px;min-height:3.4em;margin:0"></p><p class="mut" style="margin:0">この決まり手はどれ？</p><div class="ans" id="qa"></div><p id="qr" role="status" style="font-weight:700;margin:12px 0 0;min-height:1.8em"></p><button class="btn main" id="nx" type="button" hidden style="width:100%">次の一番へ</button></div>
<h2>半分は「押し出し」と「寄り切り」</h2><p>82手もありますが、実際の土俵では出る技が偏っています。2013年1月場所から2026年11月場所までの194,917番では、押し出しと寄り切りの2つで約半分を占めました。</p>
<div class="tw"><table><thead><tr><th>決まり手</th><th class="n">回数</th><th class="n">割合</th></tr></thead><tbody><tr><th>押し出し</th><td class="n">49,043回</td><td class="n">25.2%</td></tr><tr><th>寄り切り</th><td class="n">48,597回</td><td class="n">24.9%</td></tr><tr><th>叩き込み</th><td class="n">16,071回</td><td class="n">8.2%</td></tr><tr><th>突き落とし</th><td class="n">10,610回</td><td class="n">5.4%</td></tr></tbody></table></div>
<p>反対に、呼び戻しと三所攻めはどちらも2回、大股は3回だけ。褄取りは1回も出ていません。見られたら自慢できます。</p>
{game('kimarite','覚えた技を、土俵で決める。','押すか、組むか、技か。作戦を選んで立ち合いに挑む相撲育成RPGです。')}
<h2 id="list">決まり手図鑑</h2><label for="q">名前で探す</label><input type="search" id="q" placeholder="例：うっちゃり"><span class="lb">分類</span><div class="chips" id="gs"></div><p class="mut" id="cnt" role="status" style="margin:12px 0 0">82手を表示中</p>{secs}
<h2>決まり手に入らない5つの決着</h2><p>技をかけられずに勝負がつくこともあります。協会は次の5つを、82手とは別の「勝負結果（非技）」としています。</p>
<ul class="kl"><li><b>勇み足</b><em>いさみあし</em><p>攻めている側が、勢い余って先に土俵の外へ足を出す。</p></li><li><b>腰砕け</b><em>こしくだけ</em><p>相手の技によらず、自分から体勢を崩して腰から落ちる。</p></li><li><b>つき手</b><em>つきて</em><p>相手の技によらず、手が土俵につく。</p></li><li><b>つきひざ</b><em>つきひざ</em><p>相手の技によらず、膝が土俵につく。</p></li><li><b>踏み出し</b><em>ふみだし</em><p>相手の力によらず、自分から土俵の外へ足を出す。</p></li></ul>
{src([KIM,('日本相撲協会「押し出し」（回数と割合。ほかの技も各ページで確認）','https://www.sumo.or.jp/Kimarite/detail/3/'),('SPAIA「相撲の決まり手82手と非技、禁じ手」','https://spaia.jp/column/sumo/9416')])}<p class="mut">技の説明は、資料を確かめたうえで当サイトが短くまとめたものです。</p>''',JS_KM,'決まり手82手')

# ---------- 番付
D=[['横綱','2人','15番','月給330万円','番付の最高位。成績が悪くても下の番付には落ちません。','横綱より上はありません。'],
['大関','3人','15番','月給275万円','負け越すと次の場所は「角番」。角番でも負け越すと関脇に落ちます。','横綱になるには、番付編成会議の推挙と理事会の決定が必要です。'],
['関脇・小結','4人','15番','月給200万円','大関とあわせて「三役」と呼ばれます。','大関の目安は、三役で直近3場所33勝とされます。'],
['前頭','33人','15番','月給155万円','ここまでが「幕内」。横綱から前頭まで、あわせて42人以内です。','上位で大きく勝ち越すと小結・関脇が見えてきます。'],
['十両','28人','15番','月給120万円','ここから一人前の「関取」。大銀杏を結い、絹の締込を締めて土俵に上がります。','勝ち越しを重ね、幕内に空きが出れば新入幕です。'],
['幕下','120人','7番','場所手当18万円','月給はなく、1場所に7番。関取の一歩手前で、もっとも競争が激しい段です。','上位で勝ち越すと十両が見えます。十両の空きの数にも左右されます。'],
['三段目','160人','7番','場所手当12万円','雪駄と羽織が許されるのは三段目からです。','4勝以上の勝ち越しで番付が上がります。'],
['序二段','198人','7番','場所手当9万5,000円','人数がもっとも多い段で、定員はありません。','4勝以上の勝ち越しで番付が上がります。'],
['序ノ口','40人','7番','場所手当8万2,000円','番付に四股名が載る最初の段。定員はありません。','ここから始めて、横綱までは9つの段を上がります。']]
D[8][5]='4勝以上の勝ち越しで番付が上がります。'
D[5][4]='月給はなく、1場所に7番。関取の一歩手前の段です。'
W_=[34,42,50,58,66,76,85,94,100]
pyr=''.join(f'<li style="--p:{W_[i]}%"><button type="button" aria-pressed="{"true" if i==4 else "false"}">{d[0]}<small>{d[1]}</small></button></li>' for i,d in enumerate(D))
JS_BZ='''var D=%s,b=document.querySelectorAll('.pyr button');b.forEach(function(x,i){x.onclick=function(){b.forEach(function(y){y.setAttribute('aria-pressed',y===x)});var d=D[i];document.getElementById('bn').textContent=d[0];['b1','b2','b3','b4','b5'].forEach(function(k,j){document.getElementById(k).textContent=d[j+1]})}});'''%json.dumps(D,ensure_ascii=False)
d=D[4]
P['banzuke']=page('banzuke','相撲の番付のしくみ｜序ノ口から横綱までの順番と人数','相撲の番付は序ノ口から横綱まで。順番、人数、取組の数、給料の違いを、押して見られるピラミッドで説明します。昇進の条件もわかります。',f'''
<h1>番付のしくみ</h1><p class="lead">力士の地位は、いちばん下の序ノ口からいちばん上の横綱まで。段を押すと、人数や暮らしの違いが出ます。</p>
<ul class="pyr">{pyr}</ul>
<div class="tool" style="--c:var(--kuro)" aria-live="polite"><h2 id="bn" style="margin:0 0 10px">{d[0]}</h2><dl class="kv"><dt>人数</dt><dd id="b1">{d[1]}</dd><dt>1場所の取組</dt><dd id="b2">{d[2]}</dd><dt>収入</dt><dd id="b3">{d[3]}</dd><dt>特徴</dt><dd id="b4">{d[4]}</dd><dt>上への道</dt><dd id="b5">{d[5]}</dd></dl></div>
<p class="mut">人数は2027年1月場所、収入は2027年からの額です。</p>
<h2>勝ち越せば上がり、負け越せば下がる</h2><p>十両以上は15番で8勝、幕下以下は7番で4勝すると「勝ち越し」です。番付は、勝ち越しや負け越しの数と同じくらいの枚数だけ動くのが大まかな目安です。たとえば前頭8枚目で10勝5敗なら勝ち越しは5つなので、5枚ほど上がる計算になります。まわりの力士の成績でも変わるため、そのとおりになるとは限りません。</p>
<h2>「東」と「西」、えらいのは東</h2><p>番付表は東と西に分かれ、同じ地位なら東が上です。「東前頭三枚目」と「西前頭三枚目」なら、東のほうが半枚上と数えます。</p>
<h2>「関取」と呼ばれるのは十両から</h2><p>十両と幕下の間には、番付の中でもっとも大きな壁があります。十両に上がると月給が出るようになり、本場所の取組も7番から15番に増えます。収入の差は<a href="/kyuryo/">力士の給料シミュレーター</a>で計算できます。</p>
{game('banzuke','この番付を、下から全部上がる。','序ノ口で入門し、勝ち越しを重ねて横綱を目指す育成RPGです。')}
{src([GUI,NIK,OZU])}''',JS_BZ,'番付のしくみ')

# ---------- 初場所
cal=''.join(f'<tr><th>{b[0]}</th><td>{md(b[1])}（日）〜{md(b[2])}（日）</td><td>{b[3]}</td><td>{b[4]}</td></tr>' for b in BASHO)
P['hatsubasho']=page('hatsubasho','大相撲 初場所2027はいつ？日程と土俵入りの時間・見どころ','大相撲の初場所2027は1月10日（日）から24日（日）まで、両国国技館で行われます。土俵入りや取組の時間、日ごとの違い、2027年の本場所の日程をまとめました。',f'''
<h1>初場所2027の日程と時間</h1><p class="lead">2027年の初場所（令和九年一月場所）は、1月10日（日）から24日（日）まで。会場は東京の両国国技館です。</p>
<div class="next" id="next"><b>初場所 1月10日（日）初日</b><p class="mut">両国国技館　1/10〜1/24</p></div>
<p>入場券は、日本相撲協会の公式サイトで「完売」と案内されています（12月27日確認）。最新の状況は<a href="https://www.sumo.or.jp/" rel="noopener">公式サイト</a>で確かめてください。</p>
<h2>何時に見ればいい？</h2><p>人気の力士をまとめて見るなら、横綱土俵入りがある15時55分ごろからがおすすめです。大関や関脇は17時を過ぎてから登場します。</p>
<div class="tw"><table><thead><tr><th style="white-space:nowrap">時刻（目安）</th><th>土俵の上</th></tr></thead><tbody><tr><td class="n">8:45</td><td>開場</td></tr><tr><td class="n">9:20ごろ</td><td>序ノ口から幕下までの取組</td></tr><tr><td class="n">14:15</td><td>十両土俵入り</td></tr><tr><td class="n">14:35ごろ</td><td>十両の取組</td></tr><tr><td class="n">15:40</td><td>幕内土俵入り</td></tr><tr><td class="n">15:55ごろ</td><td>横綱土俵入り、中入り</td></tr><tr><td class="n">16:05ごろ</td><td>幕内の取組。17時過ぎから小結・関脇・大関・横綱</td></tr><tr><td class="n">17:55ごろ</td><td>弓取式</td></tr><tr><td class="n">18:00</td><td>終了</td></tr></tbody></table></div>
<h3>時間が変わる日</h3><ul><li>初日（1/10）：十両土俵入りが14:05、幕内土俵入りが15:30と、少し早まります。</li><li>十三日目・十四日目（1/22・23）：最初の取組が10:55からと遅くなります。</li><li>千秋楽（1/24）：幕内土俵入りは15:15。取組のあとに表彰式があります。</li></ul>
<h2>今年の初場所で変わること</h2><p>この場所から幕内の優勝賞金が1,000万円から2,000万円に上がります。力士の月給も同時に上がりました。くわしくは<a href="/kyuryo/">力士の給料</a>へ。</p>
<h2>テレビの前で遊ぶなら</h2><p>家族で<a href="/shikona/">四股名</a>を決めてから見る。勝負がついたら<a href="/kimarite/">決まり手</a>を当て合う。それだけで、知らない力士の取組も楽しくなります。</p>
{game('hatsu','15日間が終わっても、土俵は続く。','自分の力士で初場所から九州場所まで戦う育成RPG。1場所ずつ、好きなときに進められます。')}
<h2>2027年の本場所の日程</h2><div class="tw"><table style="min-width:560px"><thead><tr><th>場所</th><th>日程</th><th>会場</th><th>番付発表</th></tr></thead><tbody>{cal}</tbody></table></div>
{src([SCH,TIM,NIK])}<p class="mut">時刻は目安で、進行によって前後します。横綱土俵入り・弓取式などの「ごろ」の時刻は、協会が案内した2026年7月場所の時間割をもとにしています。</p>''',CD,'初場所2027')

# ---------- このサイトについて
P['about']=page('about','このサイトについて','相撲あそび帖の運営者、情報の扱い、プライバシーについて。',f'''
<h1>このサイトについて</h1><p>相撲あそび帖は、相撲を好きになった人が、もう少し遊べる場所として作った個人運営のサイトです。無料の相撲育成ゲーム「<a href="{GAME}about">横綱への道</a>」と同じ運営者が作っています。</p>
<h2>日本相撲協会との関係</h2><p>当サイトは日本相撲協会や相撲部屋とは関係ありません。力士の写真や協会の画像は使っていません。サイト内の絵はゲーム「横綱への道」のもので、登場するのは架空の力士です。</p>
<h2>情報の確かめ方</h2><p>日程や決まり手は日本相撲協会の公式サイトで、給料や賞金は報道で確かめ、各ページの下に出典を載せています。変更されることがあるため、観戦の前には公式の案内をご確認ください。文章の作成には生成AIを使い、出典と照らし合わせています。</p>
<h2>プライバシー</h2><p>名前やメールアドレスなどの入力はなく、当サイトが個人の情報を集めることはありません。四股名メーカーで選んだ内容は、お使いの端末の中で処理します。共有したリンクには、選んだ出身地と取り口を表す番号が入ります。</p><p>サイトの配信に Cloudflare、文字の表示に Google Fonts を使っており、表示のときに IP アドレスなどの通信情報がそれぞれの会社に送られます。ゲームへのリンクには、どのページから来たかを数える目印を付けています。</p>''')

# ---------- 出力
if __name__=='__main__':
    shutil.rmtree(OUT,ignore_errors=True);os.makedirs(OUT+'/img')
    for s,h in P.items():
        os.makedirs(os.path.join(OUT,s),exist_ok=True);open(os.path.join(OUT,s,'index.html'),'w',encoding='utf-8').write(h)
    open(OUT+'/404.html','w',encoding='utf-8').write(page('','ページが見つかりません','','<h1>ページが見つかりません</h1><p><a href="/">トップへ戻る</a></p>').replace('<link rel="canonical"','<meta name="robots" content="noindex"><link rel="canonical"'))
    open(OUT+'/style.css','w',encoding='utf-8').write(css)
    open(OUT+'/favicon.svg','w').write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#43245f"/><circle cx="32" cy="32" r="19" fill="none" stroke="#f0c75e" stroke-width="7"/><path d="M26 25v14M38 25v14" stroke="#fff" stroke-width="5"/></svg>')
    open(OUT+'/robots.txt','w').write(f'User-agent: *\nAllow: /\nSitemap: {BASE}/sitemap.xml\n')
    open(OUT+'/sitemap.xml','w').write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+''.join(f'<url><loc>{BASE}/{s+"/" if s else ""}</loc><lastmod>{UPD}</lastmod></url>' for s in P)+'</urlset>\n')
    for fn in os.listdir(H+'/img'): shutil.copy(H+'/img/'+fn,OUT+'/img/'+fn)
    z=os.path.join(H,'..','sumo-asobi.zip')
    with zipfile.ZipFile(z,'w',zipfile.ZIP_DEFLATED) as Z:
        for r,_,fs in os.walk(OUT):
            for n in fs: Z.write(os.path.join(r,n),os.path.relpath(os.path.join(r,n),OUT))
    print(BASE,len(P),'pages',os.path.getsize(z)//1024,'KB')
