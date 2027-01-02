#!/usr/bin/env node
/* 公開前の検査：公開用ZIP（または web/ フォルダー）を本物のブラウザで遊んで、合否を出す
   usage: node tools/check/check.js <yokozuna-web-….zip | web folder> [--prev <前の公開用ZIP>] [--json out.json]
          node tools/check/check.js --live <公開した ZIP>        公開のあと：本番がそのZIPと同じか（記録は残さない。ファイルを読むだけ）
   終了コード 0 = 全項目合格、1 = 不合格あり。必要なもの：Node、playwright、unzip
   手元のサーバーで動かすので、利用記録（yokozuna-hit）には何も送らない。ほかのサイトへの通信も止める */
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os'),{execFileSync}=require('child_process');
const LIVE='https://yokozuna-sumo.pages.dev',ROSTER='sumo-rpg-roster-v1';
const NEED=['index.html','version.txt','faces.js','cast.js','bout.js','women.js','tani.js','en.js','en2.js','title.webp','og-image.jpg','manifest.webmanifest','sw.js','_headers','robots.txt','sitemap.xml','privacy.html','guide.html','embed.html','shikona/index.html','.well-known/assetlinks.json'];
const FIX=path.join(__dirname,'old-save.json');
const argv=process.argv.slice(2),opt=k=>{const i=argv.indexOf(k);return i<0?null:argv.splice(i,2)[1];};
const prev=opt('--prev'),out=opt('--json'),live=argv.includes('--live'),target=argv.find(a=>!a.startsWith('--'));
if(!target||!fs.existsSync(target)){console.error('検査するZIPかフォルダーを指定してください');process.exit(2);}
const tmp=[],folder=p=>{if(fs.statSync(p).isDirectory())return p;const d=fs.mkdtempSync(path.join(os.tmpdir(),'ykz-'));tmp.push(d);execFileSync('unzip',['-q',p,'-d',d]);return d;};
const results=[];const report=(name,ok,note='')=>{results.push({name,ok,note});console.log((ok?'合格   ':'不合格 ')+name+(note?'：'+note:''));};
const must=(c,m)=>{if(!c)throw new Error(m);};
const read=(d,f)=>fs.readFileSync(path.join(d,f),'utf8');

/* Cloudflare Pages answers /embed and /guide with the .html file */
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
function serve(dir){const missing=[];const s=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';let f=path.join(dir,p);
    if(!fs.existsSync(f)&&fs.existsSync(f+'.html'))f+='.html';
    if(!f.startsWith(dir)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){if(!/favicon\.ico$/.test(p))missing.push(p);r.writeHead(404);return r.end();}
    r.writeHead(200,{'content-type':TYPES[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r);});
  return new Promise(ok=>s.listen(0,'127.0.0.1',()=>ok({url:'http://localhost:'+s.address().port,missing,close:()=>s.close()})));}

async function visitor(browser,srv,save,pc){
  const c=await browser.newContext({...(pc?{viewport:{width:1000,height:720}}:{viewport:{width:390,height:844},hasTouch:true,isMobile:true}),locale:'ja-JP',serviceWorkers:'block'});
  const pg=await c.newPage(),errors=[],outside=new Set();let bytes=0; // without the pictures and music, which load in the background after the game has started
  pg.on('pageerror',e=>errors.push(e.message));
  pg.on('response',async r=>{try{if(r.url().startsWith(srv.url)&&!/\/(art|bgm|shots)\//.test(r.url()))bytes+=(await r.body()).length;}catch(e){}});
  await pg.route(u=>u.hostname!=='localhost',r=>{outside.add(new URL(r.request().url()).hostname);r.abort();});
  if(save)await pg.addInitScript(([k,v])=>{if(!localStorage.getItem(k))localStorage.setItem(k,v);},[ROSTER,save]);
  return{pg,errors,outside,bytes:()=>bytes,close:()=>c.close(),
    roster:()=>pg.evaluate(k=>JSON.parse(localStorage.getItem(k)||'null'),ROSTER),
    screen:()=>pg.evaluate(()=>(document.querySelector('section.scr:not([hidden])')||{}).id)};}
const active=r=>r&&r.list&&r.list[r.active];
/* 場所を最後まで取る：出ているボタンを、人と同じ順番で押す */
async function playBasho(v,ms=75000){const end=Date.now()+ms;
  while(Date.now()<end){const s=await v.screen();if(s==='sResult')return;
    await v.pg.evaluate(()=>{const see=e=>e&&e.offsetParent&&!e.disabled,press=e=>{e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true}));e.click();};
      for(const q of ['#miniBtns button','#tachiBtn','.strats button','#nextBtn']){const e=[...document.querySelectorAll(q)].find(see);if(e){press(e);return;}}});
    await v.pg.waitForTimeout(130);}
  throw new Error('場所が時間内に終わらない（画面 '+await v.screen()+'）');}
const clean=v=>must(!v.errors.length,'画面のエラー '+v.errors.length+'件：'+v.errors[0]);

const TESTS={
  async '新しい人が、最初の場所を最後まで遊べる'(b,srv){const v=await visitor(b,srv);try{
    await v.pg.goto(srv.url+'/?from=check');await v.pg.waitForSelector('#quickBtn:not(.booting)',{timeout:15000});
    await v.pg.click('#quickBtn');await v.pg.waitForSelector('#sBout:not([hidden])',{timeout:10000});await playBasho(v);
    const p=active(await v.roster());must(p&&p.b===1&&p.hist.length===1,'場所の結果が保存されていない');must(p.hist[0].w>=1,'最初の1番に勝てていない');
    await v.pg.reload();await resume(v,p);must(active(await v.roster()).b===1,'開き直すと記録が変わる');
    clean(v);return p.name+' '+p.hist[0].w+'勝'+p.hist[0].l+'敗';}finally{await v.close();}},
  /* 本番と同じ住所のつもりで開き、送る代わりに手元にためる。外には何も出ない */
  async '初めての人の記録：表示されたか、3秒後と10秒後にいるか'(b,srv){const run=async(late,save)=>{const v=await visitor(b,srv,save);try{
      const L='https://yokozuna-sumo.pages.dev';await v.pg.route(L+'/**',async r=>{const q=await fetch(srv.url+new URL(r.request().url()).pathname);r.fulfill({status:q.status,contentType:q.headers.get('content-type')||undefined,body:Buffer.from(await q.arrayBuffer())});});
      await v.pg.addInitScript(late=>{window.__sent=[];navigator.sendBeacon=(u,d)=>{const at=performance.now();d.text().then(t=>__sent.push({...JSON.parse(t),at}));return true;};
        if(late){let s='hidden';Object.defineProperty(document,'visibilityState',{get:()=>s});setTimeout(()=>{s='visible';document.dispatchEvent(new Event('visibilitychange'));},2000);}},late);
      await v.pg.goto(L+'/?from=check');const last=late?'まだいる 3秒':'まだいる 10秒';if(save)await v.pg.waitForTimeout(4000);else await v.pg.waitForFunction(x=>__sent.some(s=>s.detail.includes(x)),last,{timeout:25000});
      const all=await v.pg.evaluate(()=>__sent),at=k=>all.find(x=>x.detail.includes(k)).at;if(late)must(at('まだいる 3秒')-at('裏から表示')>1800,'隠れていた間も数えている');
      const d=all.filter(x=>x.ev==='load').map(x=>x.detail).filter(x=>/開いた|裏から|まだいる/.test(x)).map(x=>x.replace('最初｜','')).join('、');clean(v);return d;}finally{await v.close();}};
    const [now,late,old]=await Promise.all([run(false),run(true),run(false,fs.readFileSync(FIX,'utf8'))]);
    must(now==='開いた 表示、まだいる 3秒、まだいる 10秒','すぐ見た人：'+now);must(late.startsWith('開いた 裏で、裏から表示、まだいる 3秒'),'裏で開いた人：'+late);must(!old,'2回目の人にも記録している：'+old);return now;},
  async '前の版で遊んだ続きから始められる'(b,srv){const old=JSON.parse(fs.readFileSync(FIX,'utf8')),o=active(old),v=await visitor(b,srv,JSON.stringify(old));try{
    await v.pg.goto(srv.url+'/');
    await resume(v,o);const p=active(await v.roster());must(p.name===o.name&&p.b===o.b&&p.hist.length===o.hist.length&&p.best===o.best,'力士の記録が変わった');
    // オート成長で、もう1場所進める（稽古、取組、結果、出来事の画面をひととおり通る）
    for(let end=Date.now()+50000;active(await v.roster()).b<=o.b;){must(Date.now()<end,'次の場所が時間内に終わらない（画面 '+await v.screen()+'）');
      await v.pg.evaluate(()=>{const $=i=>document.getElementById(i),see=e=>e&&e.offsetParent;if(!$('autoBar').hidden)return;const s=document.querySelector('section.scr:not([hidden])').id;
        if(see($('tutSkip')))$('tutSkip').click();else if(see($('autoGo'))){document.querySelectorAll('#sheet [data-a]').forEach(i=>i.checked=false);$('autoGo').click();}
        else if(s==='sHome')$('autoBtn').click();else if(s==='sResult')$('backHome').click();else if(s==='sKikyo'){const x=document.querySelector('#kChoices button')||$('kDone');if(see(x))x.click();}});await v.pg.waitForTimeout(400);}
    clean(v);return o.name+'、'+o.b+'場所の記録から、次の場所まで';}finally{await v.close();}},
  async '四股名メーカーの名前のまま入門できる'(b,srv){const v=await visitor(b,srv);try{
    await v.pg.goto(srv.url+'/shikona/?from=x_check');await v.pg.fill('#nm','けんさ');await v.pg.selectOption('#pf',{index:5});await v.pg.click('#mk');
    await v.pg.waitForSelector('#go',{state:'visible',timeout:10000});const name=await v.pg.evaluate(()=>document.querySelector('#rF b').textContent);
    await v.pg.click('#go');await v.pg.waitForSelector('#quickBtn:not(.booting)',{timeout:15000});await v.pg.click('#quickBtn');await v.pg.waitForSelector('#sBout:not([hidden])',{timeout:10000});
    const p=active(await v.roster());must(p&&p.name===name,'診断は「'+name+'」、入門は「'+(p&&p.name)+'」');
    const src=await v.pg.evaluate(()=>localStorage.getItem('ykz-src'));must(src==='x_check_shikona','流入元が '+src);
    clean(v);return name;}finally{await v.close();}},
  async '昇進と優勝の画面に画像が出て、シェアできる'(b,srv){const s=JSON.parse(fs.readFileSync(FIX,'utf8')),o=active(s),v=await visitor(b,srv);o.pos=75;o.best=75;o.lifeQ=['juryo','yusho_party'].map(kind=>({kind}));o.pendingKikyo=false;try{
    await v.pg.addInitScript(([k,x])=>{localStorage.setItem(k,x);window.__sent=[];navigator.canShare=()=>true;navigator.share=async d=>{window.__sent.push(d.files?d.files[0].size:0);};},[ROSTER,JSON.stringify(s)]);
    await v.pg.goto(srv.url+'/');await resume(v,o);await v.pg.evaluate(()=>document.getElementById('backHome').click());// the way from a result to the next event
    for(let i=1;i<=2;i++){await v.pg.waitForSelector('#sKikyo:not([hidden]) #kChoices button',{timeout:5000});must(await v.pg.isHidden('#kShot'),'選ぶ前から画像が出ている');
      await v.pg.click('#kChoices button');await v.pg.waitForFunction(()=>{const x=document.getElementById('kShot');return !x.hidden&&x.src&&x.naturalWidth===1080;},null,{timeout:15000}).catch(()=>{throw new Error(i+'つ目の画面に画像が出ない');});
      if(process.env.SHOT)await v.pg.screenshot({path:process.env.SHOT+i+'.png',fullPage:true});
      await v.pg.click('#kShare');await v.pg.waitForTimeout(200);const sent=await v.pg.evaluate(()=>window.__sent);must(sent.length===i&&sent[i-1]>2e4,'ボタンを押しても画像が渡らない');await v.pg.click('#kDone');}
    clean(v);}finally{await v.close();}},
  async '無料ゲームサイト用のページが動き、外部と通信しない'(b,srv,d){const v=await visitor(b,srv);try{
    await v.pg.goto(srv.url+'/embed');await v.pg.waitForSelector('#quickBtn:not(.booting)',{timeout:15000});await v.pg.click('#quickBtn');await v.pg.waitForSelector('#sBout:not([hidden])',{timeout:10000});
    must(!v.outside.size,'通信しようとした先：'+[...v.outside].join('、'));must(!/<body[\s>]/i.test(read(d,'embed.html')),'body タグがある（アクセス解析が自動で付く）');must(/\/embed\n\s+Content-Security-Policy/.test(read(d,'_headers')),'_headers に /embed の通信制限がない');
    clean(v);}finally{await v.close();}},
  async 'キーボードだけで、入門から次の場所の前まで遊べる'(b,srv){const v=await visitor(b,srv,null,true),kb=v.pg.keyboard,at=()=>v.pg.evaluate(()=>{const a=document.activeElement;return a.id||a.dataset.s||a.dataset.sheet||a.className;});try{
    await v.pg.goto(srv.url+'/embed');await v.pg.waitForSelector('#quickBtn:not(.booting)',{timeout:15000});await kb.press('Space');await v.pg.waitForSelector('#sBout:not([hidden])',{timeout:5000});
    for(const end=Date.now()+75000;;){must(Date.now()<end,'キーだけでは進まない（画面 '+await v.screen()+'、位置 '+await at()+'）');
      if(await v.pg.evaluate(()=>!document.getElementById('sHome').hidden&&document.getElementById('tut').hidden&&!document.getElementById('bashoBtn').disabled))break;
      await kb.press('Space');await v.pg.waitForTimeout(130);}
    await v.pg.waitForTimeout(200);must(await at()==='bashoBtn','稽古のあとの位置が '+await at());
    await kb.press('KeyS');const tab=await at();await kb.press('KeyA');await kb.press('ArrowLeft');await kb.press('ArrowLeft');must(await at()==='hist','下のメニューに移れない（'+tab+' → '+await at()+'）');
    await kb.press('KeyD');await kb.press('Enter');await v.pg.waitForSelector('#sheet:not([hidden]) #hLog',{timeout:2000});await kb.press('Escape');must(await v.pg.isHidden('#sheet'),'Escで閉じない');must(await at()==='log','閉じたあとの位置が '+await at());
    await kb.press('Escape');must(await v.screen()==='sTitle','Escで最初の画面に戻らない');clean(v);return active(await v.roster()).name;}finally{await v.close();}},
  async '取組の左右のキーが効く'(b,srv){const old=JSON.parse(fs.readFileSync(FIX,'utf8')),o=active(old);o.used=5;o.inj=0;o.basho=null;o.pendingKikyo=false;o.lifeQ=[];o.easy=o.quick=false;o.b=Math.max(o.b,6);const v=await visitor(b,srv,JSON.stringify(old),true),kb=v.pg.keyboard;try{
    await v.pg.goto(srv.url+'/embed');await v.pg.waitForSelector('.rk-card .go',{timeout:15000});await kb.press('Space');await v.pg.waitForTimeout(350);await kb.press('Space');await v.pg.waitForSelector('#sHome:not([hidden])',{timeout:5000});await v.pg.waitForTimeout(400);
    await kb.press('Enter');await v.pg.waitForSelector('#sBout:not([hidden])',{timeout:5000});for(let i=0;i<20&&!await v.pg.evaluate(()=>document.activeElement.dataset.s==='waza');i++){await kb.press(i%10<5?'KeyD':'ArrowLeft');await v.pg.waitForTimeout(80);}
    await v.pg.waitForTimeout(300);await kb.press('Space');await v.pg.waitForSelector('#tachiBtn',{state:'visible',timeout:5000});
    await v.pg.evaluate(()=>{window.__hit=[];const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t){if(/よし|ミス|早い/.test(t)&&window.__hit[window.__hit.length-1]!==t)window.__hit.push(t);return f.apply(this,arguments);};});
    for(let i=0;i<60&&!await v.pg.isVisible('#miniBtns .dir');i++){await v.pg.waitForTimeout(150);if(i>5)await kb.press('Space');}
    must(await v.pg.isVisible('#miniBtns .dir'),'左右の場面にならない');await kb.press('Space');await v.pg.waitForTimeout(80);must(!(await v.pg.evaluate(()=>window.__hit)).length,'左右の場面でSpaceが効いてしまう');
    await kb.press('KeyA');await v.pg.waitForTimeout(100);must((await v.pg.evaluate(()=>window.__hit)).length>0,'Aキーに反応しない');clean(v);}finally{await v.close();}},
  async 'スマホの縦画面で、取組の映像が横幅いっぱいに出る'(b,srv){const old=JSON.parse(fs.readFileSync(FIX,'utf8')),o=active(old);o.used=5;o.inj=0;o.basho=null;o.pendingKikyo=false;o.lifeQ=[];o.easy=o.quick=false;o.b=Math.max(o.b,6);
    // アドレスバーが出ている時の、縦が短い大きさも見る。作戦と「立つ！」が画面からはみ出さないことも確かめる
    const sizes=[[412,915],[412,700],[390,664],[360,640],[360,560]],look=async(v,q,what)=>{for(const[w,h]of sizes){await v.pg.setViewportSize({width:w,height:h});await v.pg.waitForTimeout(150);
      const r=await v.pg.evaluate(q=>{scrollTo(0,0);const a=document.getElementById('ring').getBoundingClientRect();return{x:a.left,w:a.width,b:Math.max(...[...document.querySelectorAll(q)].map(e=>e.getBoundingClientRect().bottom))};},q);
      must(r.w>=w-1&&Math.abs(r.x)<1,what+'、画面 '+w+'×'+h+' で映像の幅が '+Math.round(r.w));must(r.b>0&&r.b<=h,what+'、画面 '+w+'×'+h+' でボタンが下にはみ出す');}};
    let v=await visitor(b,srv,JSON.stringify(old));try{await v.pg.goto(srv.url+'/');await resume(v,o);await v.pg.waitForSelector('#sHome:not([hidden])',{timeout:10000});await v.pg.evaluate(()=>document.getElementById('bashoBtn').click());await v.pg.waitForSelector('.strats button',{state:'visible',timeout:10000});await look(v,'.strats button','ふだんの取組');clean(v);}finally{await v.close();}
    v=await visitor(b,srv);try{await v.pg.goto(srv.url+'/');await v.pg.waitForSelector('#quickBtn:not(.booting)',{timeout:15000});await v.pg.click('#quickBtn');await v.pg.waitForSelector('#tachiBtn',{state:'visible',timeout:10000});await look(v,'#tachiBtn','最初の取組');clean(v);}finally{await v.close();}
    return sizes.length+'つの大きさ';},
  async 'ホーム画面への追加は、埋め込みでは自動で出ず「記録」から開ける'(b,srv){const old=JSON.parse(fs.readFileSync(FIX,'utf8')),o=active(old);must(o.b>=3,'記録の場所数が足りない');for(const p of ['/embed','/']){const v=await visitor(b,srv,JSON.stringify(old));try{
    await v.pg.goto(srv.url+p);await resume(v,o);await v.pg.waitForTimeout(2200);const shown=await v.pg.isVisible('#a2hsBar');must(shown===(p==='/'),p+' で案内が'+(shown?'自動で出る':'出ない'));
    if(p==='/embed'){await v.pg.click('.tabs [data-sheet=log]');await v.pg.click('#a2hsBtn');must(await v.pg.isVisible('#a2hsBar'),'「記録」から開けない');}clean(v);}finally{await v.close();}}},
  async '場所の間に改名でき、前の四股名が星取表に残る'(b,srv){const old=JSON.parse(fs.readFileSync(FIX,'utf8')),o=active(old);o.basho=null;o.pendingKikyo=false;o.lifeQ=[];o.rival.name='宿敵丸';const v=await visitor(b,srv,JSON.stringify(old)),p=v.pg,go=async n=>{await p.fill('#kmIn',n);await p.click('#kmGo');};try{
    await p.addInitScript(()=>localStorage.setItem('ykz-a2hs','1'));await p.goto(srv.url+'/');await resume(v,o);
    for(const[w,h]of [[390,844],[360,640],[360,560]]){await p.setViewportSize({width:w,height:h});await p.waitForTimeout(100);const r=await p.evaluate(()=>{const a=document.getElementById('kmBtn').getBoundingClientRect(),n=document.getElementById('hTate').getBoundingClientRect();return a.left>=0&&a.right<=n.left+1&&a.height>=20;});must(r,'画面 '+w+'×'+h+' で「改名」が名札に重なる');}
    const was=active(await v.roster());await p.click('#kmBtn');for(const n of ['','  ',o.name,'宿敵丸']){await go(n);must(await p.isVisible('#kmMsg.ng'),'「'+n+'」が断られない');}
    must(active(await v.roster()).name===o.name,'断ったのに名前が変わった');
    await go('間違丸');await p.waitForSelector('#sheet',{state:'hidden'});await p.click('#kmBtn');await go('新風山');await p.waitForSelector('#sheet',{state:'hidden'});
    const n=active(await v.roster());must(n.name==='新風山'&&n.names.length===1&&n.names[0].from===o.name&&n.names[0].to==='新風山','改名の記録が違う '+JSON.stringify(n.names));
    for(const k of ['hist','pos','money','stats','rival','used'])must(JSON.stringify(n[k])===JSON.stringify(was[k]),'改名で '+k+' が変わった');must((await p.textContent('#hTate')).includes('新風山'),'名札が変わらない');
    await p.click('.tabs [data-sheet=hist]');must((await p.textContent('#hHist tr:first-child')).includes(o.name),'星取表に前の四股名がない');
    await p.reload();await resume(v,n);must((await p.textContent('#hTate')).includes('新風山'),'開き直すと名前が戻る');
    if(await p.isDisabled('#bashoBtn'))throw new Error('場所に進めない');await p.click('#bashoBtn');await p.waitForSelector('#sBout:not([hidden])',{timeout:10000});must((await p.textContent('#bMy'))==='新風山','取組の名前が古い');
    clean(v);return o.name+' → '+n.name;}finally{await v.close();}},
};
/* タイトルの一覧から力士を選び、稽古場まで進む */
async function resume(v,o){const go=v.pg.locator('.rk-card',{hasText:o.name}).locator('.go');await go.waitFor({state:'visible',timeout:15000}).catch(()=>{throw new Error('最初の画面に、続きの力士が出ない');});await go.click();
  await v.pg.waitForSelector('#sHome:not([hidden])',{timeout:10000});}

function files(d){
  const lack=NEED.filter(f=>!fs.existsSync(path.join(d,f)));report('必要なファイルがそろっている',!lack.length,lack.join('、'));
  const ver=read(d,'version.txt').trim(),h=read(d,'index.html');report('版の番号が本体と同じ',h.includes("'"+ver+"'")&&!h.includes('__BUILD__'),ver);
  report('Google検索の確認用の文字がある',/<head>[\s\S]*<meta name="google-site-verification" content="[\w-]{20,}">[\s\S]*<\/head>/.test(h));} // the tag must stay: without it Search Console drops the ownership

(async()=>{const d=folder(target);
  if(live){const get=async p=>{const r=await fetch(LIVE+p,{cache:'no-store'});return{ok:r.ok,h:r.headers,t:await r.text()};},strip=t=>t.replace(/<!-- Cloudflare Pages Analytics -->.*?<!-- Cloudflare Pages Analytics -->/gs,'').replace(/<script[^>]*cloudflareinsights[^>]*><\/script>/g,'').trim();
    for(const[p,f]of[['/','index.html'],['/version.txt','version.txt'],['/shikona/','shikona/index.html'],['/embed','embed.html'],['/guide','guide.html'],['/faces.js','faces.js'],['/cast.js','cast.js'],['/bout.js','bout.js'],['/women.js','women.js'],['/en.js','en.js']]){const r=await get(p);report('本番の '+p+' がZIPと同じ',r.ok&&strip(r.t)===strip(read(d,f)),r.ok?'':'開けない');}
    const e=await get('/embed');report('本番の /embed にアクセス解析がない',e.ok&&!/cloudflareinsights/.test(e.t)&&!!e.h.get('content-security-policy'));
  }else{files(d);const {chromium}=require('playwright'),b=await chromium.launch(),srv=await serve(d);
    const only=process.env.ONLY;
    await Promise.all(Object.entries(TESTS).filter(([n])=>!only||n.includes(only)).map(async([n,f])=>{for(let i=1;;i++)try{report(n,true,await f(b,srv,d)||'');return;}catch(e){report(n,false,String(e.message).split('\n')[0]);return;}}));
    if(!only){const size=async dir=>{const s=await serve(dir),v=await visitor(b,s);await v.pg.goto(s.url+'/');await v.pg.waitForSelector('#quickBtn:not(.booting)',{timeout:15000});await v.pg.waitForTimeout(3000);const n=v.bytes();await v.close();s.close();return n;};
      const now=await size(d),was=prev?await size(folder(prev)):null;report('読み込む量（絵と音楽を除く）',now<(was?was*1.1+5e4:8e6),(now/1e6).toFixed(2)+'MB'+(was?'（前の版 '+(was/1e6).toFixed(2)+'MB）':''));
      report('見つからないファイルがない',!srv.missing.length,[...new Set(srv.missing)].slice(0,5).join('、'));}
    await b.close();srv.close();}
  tmp.forEach(t=>fs.rmSync(t,{recursive:true,force:true}));
  const bad=results.filter(r=>!r.ok).length;console.log(bad?`不合格 ${bad}件`:`全${results.length}項目に合格`);
  if(out)fs.writeFileSync(out,JSON.stringify({target:path.basename(target),at:new Date().toISOString(),ok:!bad,results},null,1));process.exit(bad?1:0);
})().catch(e=>{console.error(e);process.exit(2);});
