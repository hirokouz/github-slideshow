/* yokozuna-hit: 「横綱への道」の利用記録を受け取り、管理画面を出す Worker
   - POST /e      ゲームから届く記録 {vid, src, ev, detail, lang}  → D1 events に保存（ctx.waitUntil で非同期）
   - GET  /admin?key=…&days=30   管理画面（HTML）
   - GET  /stats?key=…&days=30   同じ集計を JSON で
   個人情報は保存しない：vid は端末ごとのランダムな番号、IP は保存しない
   バインディング：DB（D1 yokozuna-analytics）　シークレット：ADMIN_KEY（管理画面の合言葉） */
const ORIGIN_RE = /^https:\/\/([a-z0-9-]+\.)?yokozuna-sumo\.pages\.dev$/;
const EVENTS = new Set(['land', 'open', 'start', 'basho', 'promo', 'retire', 'lang', 'share', 'life', 'kikyo', 'gacha', 'auto', 'tut', 'err', 'reset', 'load', 'love', 'bgm', 'create', 'redo', 'a2hs']);
// SNS の参照元（アプリ内ブラウザやリンク短縮のホスト名）を SNS 名にまとめる。?from= の値はそのまま
const SNS = [[/^(t\.co|(mobile\.)?(x|twitter)\.com)$/, 'x'], [/(^|\.)instagram\.com$/, 'instagram'], [/(^|\.)facebook\.com$|^fb\.me$/, 'facebook'],
  [/(^|\.)threads\.(net|com)$/, 'threads'], [/(^|\.)tiktok\.com$/, 'tiktok'], [/(^|\.)line\.me$/, 'line'], [/(^|\.)youtube\.com$|^youtu\.be$/, 'youtube'],
  [/(^|\.)bsky\.app$/, 'bluesky'], [/(^|\.)note\.com$/, 'note'], [/(^|\.)reddit\.com$/, 'reddit']];
const normSrc = s => { for (const [re, n] of SNS) if (re.test(s)) return n; return s; };
/* 日別グラフの流入元：投稿ごと・ページごとの目印は分けず、サイト単位にまとめる。[キー, 名前, 明るい画面の色, 暗い画面の色]。並びは積み上げの順（隣の色が見分けられる順）
   四股名メーカーからゲームへ来た人は 値_shikona で届く。値があれば元のサイト（x_0110_shikona → X）、なければ四股名メーカーに数える */
const SITES = [['kokoshinro', '甲子園台帳', '#257de0', '#338ced'], ['x', 'X', '#f47230', '#e76624'], ['instagram', 'Instagram', '#00b894', '#00a888'], ['game16', '無料ゲームnet', '#f2a600', '#d28e05'],
  ['shikona', '四股名メーカー', '#ee7fac', '#e24d8b'], ['direct', 'ダイレクト', '#008a17', '#0aac23'], ['other', 'その他', '#8a8f98', '#8a8f98']];
const siteOf = v => { const s = String(v || ''), h = s.split('_')[0]; return /^shikona_page/.test(s) ? null // 四股名メーカーのページを見ただけの記録（ゲームとは別の端末番号）は数えない
  : /^kokoshinro(\.|$)/.test(h) || /(^|\.)kokoshinro\.com$/.test(s) ? 'kokoshinro' : h === 'x' || s === 'share_x' ? 'x' : h === 'instagram' || h === 'ig' ? 'instagram'
  : h === 'game16' || /(^|\.)game16\.net$/.test(s) ? 'game16' : h === 'shikona' ? 'shikona' : h === 'direct' ? 'direct' : 'other'; };
/* 実際にプレーした：来た・動いただけでなく、入門や場所などでゲームを進めた記録がある */
const PLAY_SQL = "ev IN ('start','basho','promo','retire','life','kikyo','gacha','auto','love','redo')";
/* 新規：その日に初めて来た端末、再訪：前の日までに来たことがある端末 */
const VISIT = [['再訪', '#6a4ce2', '#9887ef'], ['新規', '#ec4647', '#eb6263']];
/* 日ごとの人数。v はサイトごと、f は [再訪, 新規]。play なら、その日にプレーした人だけ。期間の毎日を並べ、来なかった日は 0 */
function bySite(daily, since, until, play) {
  const m = {}; for (let t = Date.parse(since + 'T00:00:00Z'), e = Date.parse(until + 'T00:00:00Z'); t <= e; t += 86400e3) m[new Date(t).toISOString().slice(0, 10)] = { v: SITES.map(() => 0), f: [0, 0] };
  for (const r of daily) { const i = SITES.findIndex(x => x[0] === siteOf(r.src)), c = Number(r.users) || 0, x = m[r.day]; if (i < 0 || !x || (play && !Number(r.played))) continue; x.v[i] += c; x.f[Number(r.fresh) ? 1 : 0] += c; }
  return Object.entries(m).map(([d, x]) => ({ d: d.slice(5).split('-').map(Number).join('/'), w: '日月火水木金土'[new Date(d + 'T00:00:00Z').getUTCDay()], ...x, n: x.f[0] + x.f[1] }));
}
/* 日別の利用者を積み上げた棒グラフ。色分けは「流入元」と「新規・再訪」を画面で切りかえる（両方の棒を描いておき、片方を隠す）。棒を押す（なぞる・左右キー）と、その日の内訳が上に出る */
function siteChart(rows, play) {
  const mx0 = Math.max(0, ...rows.map(r => r.n)), N = rows.length;
  if (!mx0) return `<p class="none">この期間に${play ? 'プレーした' : '来た'}人はまだいません。</p>`;
  const p10 = 10 ** Math.floor(Math.log10(Math.max(1, mx0 / 4))), step = [1, 2, 5, 10].map(x => x * p10).find(x => x * 4 >= mx0), mx = Math.ceil(mx0 / step) * step;
  let g = ''; for (let v = 0; v <= mx; v += step) g += `<i class="gl" style="bottom:${v / mx * 100}%"><span>${v}</span></i>`;
  const every = Math.ceil(N / 6), M = [['v', 's', SITES.map(x => x[1])], ['f', 'f', VISIT.map(x => x[0])]];
  const stack = (r, k, c, q) => `<span class="st ${q}" style="height:${r.n / mx * 100}%">${r[k].map((v, j) => v ? `<i class="${c}${j}" style="flex-grow:${v}"></i>` : '').reverse().join('')}</span>`;
  const cols = rows.map((r, i) => `<button type="button" tabindex="${i === N - 1 ? 0 : -1}" aria-pressed="${i === N - 1}" aria-label="${r.d} 合計${r.n}人 新規${r.f[1]}人 再訪${r.f[0]}人${r.v.map((v, j) => v ? ' ' + SITES[j][1] + v + '人' : '').join('')}">${r.n ? M.map(([k, c], q) => stack(r, k, c, 'q' + q)).join('') : ''}${N <= 14 && r.n ? `<b style="bottom:${r.n / mx * 100}%">${r.n}</b>` : ''}${(N - 1 - i) % every === 0 ? `<em${i === N - 1 ? ' class="e"' : ''}>${r.d}</em>` : ''}</button>`).join('');
  const legend = M.map(([k, c, names], q) => `<div class="q${q}">${names.map((nm, j) => { const t = rows.reduce((a, r) => a + r[k][j], 0); return `<span${t ? '' : ' class="z"'}><i class="${c}${j}"></i>${nm} <b>${t}</b></span>`; }).join('')}</div>`).join('');
  return `<figure class="chart" id="chart"><div class="by" role="group" aria-label="色分け"><span>色分け</span><button type="button" aria-pressed="true">流入元</button><button type="button" aria-pressed="false">新規・再訪</button></div>
<p class="rd" id="rd" aria-live="polite"></p><div class="plot${N > 60 ? ' thin' : ''}"><div class="grid" aria-hidden="true">${g}</div><div class="cols" id="cols" role="group" aria-label="日別の${play ? 'プレーした人' : '利用者'}（積み上げ）">${cols}</div></div>
<figcaption class="lg">${legend}<small>数字は期間中の日ごとの人数の合計。棒を押すと、その日の内訳が出ます。新規は初めて来た日、再訪は前の日までに来たことがある人${play ? '（プレーしたかどうかは問わない）' : ''}です。</small></figcaption></figure>
<script>(()=>{const R=${JSON.stringify(rows)},M=${JSON.stringify(M)},$=i=>document.getElementById(i),c=$('cols'),B=[...c.children],rd=$('rd'),T=[...document.querySelectorAll('.by button')];let cur=R.length-1,q=0;
const el=(t,x,k)=>{const e=document.createElement(t);if(x)e.textContent=x;if(k)e.className=k;return e};
const draw=()=>{const r=R[cur],[k,p,names]=M[q];rd.replaceChildren(el('span',r.d+'（'+r.w+'）'+(cur===R.length-1?'今日':'')),el('b',r.n+'人'));r[k].forEach((v,j)=>{if(!v)return;const s=el('span','','k');s.append(el('i','',p+j),names[j]+' ',el('b',String(v)));rd.append(s)});if(!q&&r.n)rd.append(el('span','（新規 '+r.f[1]+'・再訪 '+r.f[0]+'）'))};
const pick=i=>{if(i===cur||!R[i])return;B[cur].setAttribute('aria-pressed','false');B[cur].tabIndex=-1;cur=i;B[i].setAttribute('aria-pressed','true');B[i].tabIndex=0;draw()};
const by=i=>{q=i;$('chart').classList.toggle('m1',i===1);T.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));try{localStorage.setItem('by',i)}catch(e){}draw()};
B.forEach((b,i)=>{b.onclick=()=>pick(i);b.onfocus=()=>pick(i);b.onpointerenter=e=>{if(e.pointerType==='mouse')pick(i)}});T.forEach((b,i)=>{b.onclick=()=>by(i)});
c.onkeydown=e=>{const d={ArrowLeft:-1,ArrowRight:1}[e.key];if(d&&B[cur+d]){e.preventDefault();B[cur+d].focus()}};let s=0;try{s=+localStorage.getItem('by')||0}catch(e){}by(s===1?1:0)})()</script>`;
}
const day = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10); // 日本時間の日付
/* ボット・クローラー：自動ツールの User-Agent か、データセンター・クラウドの通信会社から来た端末。ふだんの集計からは除く（&bots=1 で含める） */
const BOT_ORG = ['Amazon', 'Google LLC', 'Meta Platforms', 'Microsoft', 'Palo Alto', 'M247', 'VPN', 'OVH', 'DigitalOcean', 'Hetzner', 'Akamai', 'Cloudflare', 'Anthropic', 'INCUBATEC', 'code200', 'Linode', 'Oracle', 'Alibaba', 'Tencent', 'Contabo', 'Vultr', 'Leaseweb', 'Datacamp', 'Zscaler'];
let IDX = false; const MEMO = new Map(); // table made once per isolate; admin pages reused for 20 s
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').slice(0, n);
/* 端末のまとめ（来た・動いたの記録に毎回残し、ユーザーのプロフィール users.dev には最新を入れる。画面に出すのはプロフィールだけ）：「iOS 15.2・Xアプリ｜JP｜NTT DOCOMO」。User-Agent と接続元の国・通信会社だけで、IP は残さない */
function devSum(request) {
  const ua = String(request.headers.get('User-Agent') || ''), cf = request.cf || {}; let m, os = '不明';
  if ((m = ua.match(/(?:iPhone|CPU) OS (\d+)[_.](\d+)/))) os = (/iPad/.test(ua) ? 'iPadOS ' : 'iOS ') + m[1] + '.' + m[2];
  else if ((m = ua.match(/Android (\d+(?:\.\d+)?)/))) os = 'Android ' + m[1];
  else if (/Windows/.test(ua)) os = 'Windows'; else if (/CrOS/.test(ua)) os = 'ChromeOS'; else if (/Mac OS X/.test(ua)) os = 'Mac'; else if (/Linux/.test(ua)) os = 'Linux';
  const bot = /bot|crawl|spider|slurp|headless|lighthouse|playwright|puppeteer|selenium|phantom|python|curl|wget|node-fetch|axios/i.test(ua) || !ua;
  const app = /Twitter/i.test(ua) ? 'Xアプリ' : / Line\//.test(ua) ? 'LINEアプリ' : /Instagram/.test(ua) ? 'Instagramアプリ' : /FBAN|FBAV|FB_IAB/.test(ua) ? 'Facebookアプリ' : /GSA\//.test(ua) ? 'Googleアプリ' : /; wv\)/.test(ua) ? 'アプリ内' : '';
  const br = app || (/EdgA?\/|EdgiOS/.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' + (((m = ua.match(/(?:Chrome|CriOS)\/(\d+)/)) && ' ' + m[1]) || '') : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : 'その他');
  return clean((bot ? '自動(ボット)・' : '') + os + '・' + br + '｜' + (cf.country || '?') + '｜' + String(cf.asOrganization || '?').slice(0, 22), 60);
}
const cors = o => ORIGIN_RE.test(o || '') ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' } : {};

/* 端末の1日ごとのまとめ（表 dd：1端末・1日・1流入元で1行）。終わった日は最初に開いたときに1回だけ作って残し、今日の分だけ記録から数える。
   画面を開くたびに全部の記録を読むと、D1 の無料枠（1日500万行）を使い切って読めなくなる（2027-01-01 に起きた）。lastb・love は「番号12桁＋内容」 */
const DD_COLS = "day, vid, src, n, t0, t1, opens, creates, starts, basho, shares, evs, played, promo, startd, lang, lastb, love";
const DD_SEL = `SELECT day, vid, src, COUNT(*) AS n, MIN(created_at) AS t0, MAX(created_at) AS t1, SUM(ev='open') AS opens, SUM(ev='create') AS creates, SUM(ev='start') AS starts, SUM(ev='basho') AS basho,
  SUM(ev='share') AS shares, SUM(ev IN ('life','kikyo')) AS evs, MAX(${PLAY_SQL}) AS played,
  MAX(ev='promo' AND detail='juryo') + 2 * MAX(ev='promo' AND detail='makuuchi') + 4 * MAX(ev='promo' AND detail='ozeki') + 8 * MAX(ev='promo' AND detail='yokozuna') AS promo,
  MAX(CASE WHEN ev='start' THEN detail END) AS startd, MAX(lang) AS lang, MAX(CASE WHEN ev='basho' THEN printf('%012d', id) || detail END) AS lastb, MAX(CASE WHEN ev='love' THEN printf('%012d', id) || detail END) AS love FROM events`;
const isBot = dev => { const s = String(dev || ''), p = s.split('｜'); return s.startsWith('自動') || /｜CDN$/i.test(s) || (p.length > 2 && BOT_ORG.some(o => p.slice(2).join('｜').toLowerCase().includes(o.toLowerCase()))); };
const all = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).all().then(r => r.results || []);
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
/* 端末ごとに、全期間の日別のまとめを読む。ボットと、play なら期間内にプレーしていない端末を除く */
async function devices(env, since, bots, play) {
  const today = day();
  if (!IDX) { await env.DB.prepare(`CREATE TABLE IF NOT EXISTS dd (day TEXT, vid TEXT, src TEXT, n, t0, t1, opens, creates, starts, basho, shares, evs, played, promo, startd, lang, lastb, love, PRIMARY KEY (day, vid, src)) WITHOUT ROWID`).run(); IDX = true; }
  const last = ((await all(env, 'SELECT MAX(day) AS d FROM dd'))[0] || {}).d || '';
  if (last < addDays(today, -1)) await env.DB.prepare(`INSERT OR REPLACE INTO dd (${DD_COLS}) ${DD_SEL} WHERE day > ?1 AND day < ?2 GROUP BY day, vid, src`).bind(last, today).run();
  const [old, now, users] = await Promise.all([all(env, 'SELECT * FROM dd WHERE day < ?1', today), all(env, `${DD_SEL} WHERE day = ?1 GROUP BY day, vid, src`, today), all(env, 'SELECT vid, dev FROM users')]);
  const dev = new Map(users.map(u => [u.vid, u.dev || ''])), m = new Map();
  for (const r of old.concat(now)) { if (!bots && isBot(dev.get(r.vid))) continue; const u = m.get(r.vid); if (u) u.rows.push(r); else m.set(r.vid, { vid: r.vid, dev: dev.get(r.vid) || '', rows: [r] }); }
  for (const u of m.values()) {
    const R = u.rows, sum = k => R.reduce((a, r) => a + (Number(r[k]) || 0), 0), top = k => R.reduce((a, r) => r[k] != null && (a == null || r[k] > a) ? r[k] : a, null), cut = v => v == null ? null : v.slice(12);
    u.inp = R.filter(r => r.day >= since);
    if (!u.inp.length || (play && !u.inp.some(r => Number(r.played)))) { m.delete(u.vid); continue; }
    const promo = R.reduce((a, r) => a | Number(r.promo), 0);
    Object.assign(u, { src: R.reduce((a, r) => r.src < a ? r.src : a, R[0].src), d0: R.reduce((a, r) => r.day < a ? r.day : a, R[0].day), first: R.reduce((a, r) => r.t0 < a ? r.t0 : a, R[0].t0), last: top('t1'), n: sum('n'), days: new Set(R.map(r => r.day)).size,
      opens: sum('opens'), creates: sum('creates'), starts: sum('starts'), basho: sum('basho'), shares: sum('shares'), evs: sum('evs'), flags: promo, promo: promo & 8 ? 4 : promo & 4 ? 3 : promo & 2 ? 2 : promo & 1, startd: top('startd'), lang: top('lang'), love: cut(top('love')), lastBasho: cut(top('lastb')) });
  }
  return m;
}
async function stats(env, days, bots, play) {
  const until = day(), since = addDays(until, 1 - days), M = await devices(env, since, bots, play), U = [...M.values()];
  const [sh, rec] = await Promise.all([all(env, "SELECT vid, detail FROM events WHERE ev = 'share' AND +day >= ?1", since), all(env, 'SELECT created_at, src, ev, detail, lang, vid FROM events ORDER BY id DESC LIMIT 300')]);
  const group = (list, key, make, add) => { const g = new Map(); for (const x of list) { const k = key(x); if (!g.has(k)) g.set(k, make(k)); add(g.get(k), x); } return [...g.values()]; };
  const rows = U.flatMap(u => u.inp.map(r => ({ u, r }))), desc = k => (a, b) => b[k] - a[k];
  // 流入元ごと：期間内に来た人数・新しく来た人数・開いた回数
  const sources = group(rows, x => x.r.src, src => ({ src, S: new Set(), N: new Set(), opens: 0 }), (g, { u, r }) => { g.S.add(u.vid); if (u.d0 >= since) g.N.add(u.vid); g.opens += Number(r.opens); }).map(g => ({ src: g.src, users: g.S.size, new_users: g.N.size, opens: g.opens })).sort(desc('users'));
  // 日ごと・流入元ごとの人数。fresh はその日に初めて来た端末、played はその日にプレーした端末
  const daily = group(rows, ({ u, r }) => [r.day, r.src, r.day === u.d0, r.played].join('|'), () => ({ users: 0 }), (g, { u, r }) => { Object.assign(g, { day: r.day, src: r.src, fresh: r.day === u.d0 ? 1 : 0, played: Number(r.played) }); g.users++; });
  // どこまで進んだか（期間内に来た人が、これまでに届いた段階）
  const funnel = group(U, u => u.src, src => ({ src, users: 0, loaded: 0, created: 0, started: 0, played_basho: 0, juryo: 0, makuuchi: 0, ozeki: 0, yokozuna: 0 }), (g, u) => { g.users++; g.loaded += u.opens > 0; g.created += u.creates > 0; g.started += u.starts > 0; g.played_basho += u.basho > 0; g.juryo += u.flags & 1; g.makuuchi += u.flags >> 1 & 1; g.ozeki += u.flags >> 2 & 1; g.yokozuna += u.flags >> 3 & 1; }).sort(desc('users'));
  // また来たか：初めて来た日の翌日・7日以降に、もう一度来た人
  const retention = group(U.filter(u => u.d0 >= since), u => u.src, src => ({ src, new_users: 0, came_next_day: 0, came_after_7days: 0, eligible_next_day: 0, eligible_7days: 0 }), (g, u) => { const d1 = addDays(u.d0, 1), d7 = addDays(u.d0, 7); g.new_users++; g.came_next_day += u.rows.some(r => r.day === d1); g.came_after_7days += u.rows.some(r => r.day >= d7); g.eligible_next_day += d1 <= until; g.eligible_7days += d7 <= until; }).sort(desc('new_users'));
  // 1人あたりの場所数
  const basho = group(rows.filter(x => Number(x.r.basho)), x => x.r.src, src => ({ src, basho: 0, P: new Set() }), (g, { u, r }) => { g.basho += Number(r.basho); g.P.add(u.vid); }).map(g => ({ src: g.src, basho: g.basho, players: g.P.size, per_player: Math.round(g.basho * 10 / g.P.size) / 10 })).sort(desc('basho'));
  // シェア：どの場面で、何で（スマホの共有メニュー sheet ／ X）シェアされたか
  const shares = group(sh.filter(r => M.has(r.vid)), r => r.detail, detail => ({ detail, shares: 0, P: new Set() }), (g, r) => { g.shares++; g.P.add(r.vid); }).map(g => ({ detail: g.detail, shares: g.shares, users: g.P.size })).sort(desc('shares'));
  const recent = rec.filter(r => M.has(r.vid)).slice(0, 50).map(r => ({ ...r, vid: r.vid.slice(0, 6) }));
  // いまの番付：期間内に場所を終えた人それぞれの、最後の場所。端末：OS・ブラウザ
  const ranks = U.filter(u => u.inp.some(r => r.lastb)).map(u => ({ detail: u.lastBasho }));
  const devs = group(U.filter(u => u.dev.includes('｜')), u => u.dev.split('｜')[0], dev => ({ dev, users: 0 }), g => { g.users++; }).sort(desc('users')).slice(0, 20);
  return { since, until, days, bots: !!bots, play: !!play, sources, daily, funnel, retention, basho, shares, recent, ranks, devs };
}
/* ゲーム内の出来事：イベントの選択・帰省・ガチャ・オート・遊び方の説明。読む行が多いので、開いたときだけ数える */
async function actsData(env, days, bots, play) {
  const until = day(), since = addDays(until, 1 - days), M = await devices(env, since, bots, play), g = new Map();
  for (const r of await all(env, "SELECT ev, detail, vid, COUNT(*) AS n FROM events WHERE ev IN ('life','kikyo','gacha','auto','tut','bgm','create','redo','a2hs') AND day >= ?1 GROUP BY ev, detail, vid", since)) {
    if (!M.has(r.vid)) continue; const k = r.ev + '|' + r.detail, x = g.get(k) || { ev: r.ev, detail: r.detail, n: 0, users: 0 }; x.n += Number(r.n); x.users++; g.set(k, x); }
  return { since, until, days, bots: !!bots, play: !!play, acts: [...g.values()].sort((a, b) => b.n - a.n) };
}

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (a, b) => b ? Math.round(a * 100 / b) + '%（' + a + '/' + b + '）' : '—';
const SRC_LABEL = { kokoshinro: '甲子園台帳のバナー', 'kokoshinro.com': '甲子園台帳のリンク', direct: '直接・不明。LINE などのアプリ内からも多い',
  share: 'プレイヤーのシェア・スマホの共有', share_x: 'プレイヤーのシェア・X', x: 'X', instagram: 'Instagram', ig: 'Instagram', facebook: 'Facebook', fb: 'Facebook',
  threads: 'Threads', tiktok: 'TikTok', line: 'LINE', youtube: 'YouTube', bluesky: 'Bluesky', note: 'note', reddit: 'Reddit',
  android: 'Android アプリ', pwa: 'ホーム画面のアイコンから', freem: 'ふりーむ！', game16: '無料ゲームnet', shikona: '四股名メーカー', plicy: 'PLiCy', itch: 'itch.io' };
const srcLab = s => { const b = String(s || '').split('_')[0]; return SRC_LABEL[s] || (b !== s && SRC_LABEL[b] && SRC_LABEL[b] + '・' + s.slice(b.length + 1)) || ''; };
const SHARE_LABEL = { juryo: '十両昇進', nyumaku: '新入幕', ozeki: '大関昇進', yokozuna: '横綱昇進', yusho: '幕内優勝', retire: '引退', sheet: 'スマホの共有（文章のみ）', sheet_img: 'スマホの共有（画像つき）', save: '画像を保存', x: 'X' };
const shareLab = d => String(d || '').split('/').map(x => SHARE_LABEL[x] || x).join('・');
const LIFE_LABEL = { juryo: '十両昇進', nyumaku: '新入幕', ozeki_up: '大関昇進', yokozuna_up: '横綱昇進', yusho_party: '優勝の祝勝会', congrat: 'お祝い', partner: '恋人・妻', tani: 'タニマチ', rival: '宿敵',
  meet: '出会い', confess: '告白', gift: '贈り物', visit: '会いに行く', apart: 'すれ違い', breakup: '別れ', propose: 'プロポーズ', wedding: '結婚披露宴', baby: '子どもの誕生', move_out: '部屋を出る',
  caught: '見つかる', tempt: '誘惑', scoop: '週刊誌', tani_invite: 'タニマチの誘い', tani_leave: 'タニマチが離れる', school: '相撲教習所', class: '教習所の授業', graduate: '教習所の卒業',
  rival_yoko: '宿敵の横綱昇進', record: '優勝回数の記録', hono: '奉納土俵入り', yoko_warn: '横綱審議委員会', tsuna_advice: '綱取りの助言', retire_talk: '引退の相談', nisei_press: '二代目の取材', nisei_father: '二代目と父', nisei_pass: '二代目' };
const actLab = (ev, d) => { const t = String(d || ''), i = t.indexOf('/'), k = i < 0 ? t : t.slice(0, i), c = i < 0 ? '' : t.slice(i + 1), j = c.indexOf(':'), pick = !c ? '' : j < 0 ? '・選択' + c : '・「' + c.slice(j + 1) + '」';
  if (ev === 'life') { const [a, b] = k.split(':'); return (LIFE_LABEL[a] || a) + (b ? '（' + (LIFE_LABEL[b] || b) + '）' : '') + pick; }
  if (ev === 'kikyo') return '帰省「' + k + '」' + pick; if (ev === 'gacha') return 'ガチャ ' + k + '回引き'; if (ev === 'auto') return 'オートを使った'; if (ev === 'tut') return k === 'done' ? '遊び方の説明を最後まで見た' : '遊び方の説明を飛ばした（' + k.replace('skip:', '') + '枚目）'; return d; };
const EV_LABEL = { life: 'イベント', kikyo: '帰省', gacha: 'ガチャ', auto: 'オート', tut: '説明', land: '来た', open: '動いた', start: '入門', basho: '場所', promo: '昇進', retire: '引退', lang: '言語', share: 'シェア', err: 'エラー', reset: 'データ消去', load: '読み込み', love: '恋愛', bgm: 'BGM', create: '入門画面', redo: '入門し直し', a2hs: 'ホーム画面に追加' };
/* 場所の記録「東幕下12枚目 5-2 優勝｜押A88 力B79 技A90 速S102 158kg」（古い記録は「幕下 5-2」だけ）を分ける */
const DIVS_J = ['前相撲', '序ノ口', '序二段', '三段目', '幕下', '十両', '前頭', '小結', '関脇', '大関', '横綱'];
const bp = d => { const [a, g] = String(d || '').split('｜'), m = a.match(/^(東|西)?(前相撲|序ノ口|序二段|三段目|幕下|十両|前頭|小結|関脇|大関|横綱)(\d+枚目)?\s*(.*)$/) || [];
  const gs = (g || '').split(' ').map(x => x.match(/^(押|力|技|速)([SABCDEF])(\d+)$/)).filter(Boolean).map(x => ({ k: x[1], g: x[2], v: +x[3] })), kg = ((g || '').match(/(\d+)kg/) || [])[1];
  return { div: m[2] || '', rank: m[2] ? (m[1] || '') + m[2] + (m[3] || '') : a, rec: m[4] || '', gs, kg }; };
const GRADE = v => [[100, 'S'], [85, 'A'], [70, 'B'], [55, 'C'], [40, 'D'], [25, 'E'], [0, 'F']].find(x => v >= x[0])[1];
const chips = (gs, kg) => gs.length ? `<span class="gs">${gs.map(x => `<span class="g ${x.g}" title="${x.v}">${x.k}${x.g}<small>${x.v}</small></span>`).join('')}${kg ? `<span class="kg">${kg}kg</span>` : ''}</span>` : '';
const bashoHtml = d => { const b = bp(d); return esc(b.rank + ' ' + b.rec) + (b.gs.length ? ' ' + chips(b.gs, b.kg) : ''); };
const PROMO = { juryo: '十両', makuuchi: '幕内', ozeki: '大関', yokozuna: '横綱' };
const jst = iso => { const t = new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString(); return t.slice(5, 7).replace(/^0/, '') + '/' + t.slice(8, 10).replace(/^0/, '') + ' ' + t.slice(11, 16); };
const HEAD = t => `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>${t}</title>
<style>
:root{--bg:#f6f3ec;--card:#fffdf8;--fg:#1d1a16;--mut:#6f675a;--line:#e3dac8;--acc:#9a2b25;--gold:#b8862a;--bar:#d9b45a;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#10131f;--card:#181c2c;--fg:#f1ead8;--mut:#a59d8c;--line:#2c3248;--acc:#e2b04a;--gold:#e2b04a;--bar:#8a6a2a;color-scheme:dark}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.55 system-ui,-apple-system,"Hiragino Sans","Yu Gothic",sans-serif;-webkit-text-size-adjust:100%}
main{max-width:720px;margin:0 auto;padding:12px max(14px,env(safe-area-inset-right)) 40px max(14px,env(safe-area-inset-left));display:grid;gap:18px}
.top{position:sticky;top:0;z-index:2;background:var(--bg);padding:10px 0 8px;margin:-12px 0 0;display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid var(--line)}
h1{font-size:18px;margin:0}.tabs{display:flex;gap:6px}.tabs a{white-space:nowrap;padding:6px 12px;border:1px solid var(--line);border-radius:999px;color:var(--fg);text-decoration:none;font-size:14px;background:var(--card)}.tabs a.on{background:var(--acc);border-color:var(--acc);color:#fff}
.period{font-size:12.5px;color:var(--mut);margin:0}
.kpis{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}@media (min-width:600px){.kpis{grid-template-columns:repeat(4,1fr)}}
.kpi{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;display:grid;gap:2px}.kl{font-size:12.5px;color:var(--mut)}.kv{font-size:30px;font-weight:800;font-variant-numeric:tabular-nums;line-height:1.1}.kv small,.big small{font-size:13px;font-weight:600;margin-left:2px;color:var(--mut)}
h2{font-size:15px;margin:4px 0 -6px;color:var(--acc)}
.src{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;display:grid;gap:8px}
.src header{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}.src h3{margin:0;font-size:16px;word-break:break-all}.lab{margin:0;font-size:12.5px;color:var(--mut)}
.big{font-size:28px;font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap;line-height:1.1}
.sub{margin:0;font-size:12.5px;color:var(--mut)}
.steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,1fr);gap:6px}@media (min-width:600px){.steps{grid-template-columns:repeat(8,1fr)}}
.steps li{position:relative;overflow:hidden;border:1px solid var(--line);border-radius:8px;padding:5px 8px;display:flex;justify-content:space-between;align-items:baseline;font-size:12.5px}
.steps li b{font-size:16px;font-variant-numeric:tabular-nums}.steps li i{position:absolute;left:0;bottom:0;height:3px;width:var(--w);background:var(--gold)}.steps li.z{opacity:.45}
.bars,.list,.log{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.bars li{display:grid;grid-template-columns:44px 1fr 32px;gap:8px;align-items:center;font-size:13px}.bars .bar{height:12px;background:var(--line);border-radius:6px;overflow:hidden}.bars .bar i{display:block;height:100%;width:var(--w);background:var(--bar)}
.bars b{text-align:right;font-variant-numeric:tabular-nums}.bars .t{grid-column:2/4;font-size:11.5px;color:var(--mut);margin-top:-4px;word-break:break-all}
.list li{display:flex;gap:10px;align-items:baseline;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:8px 12px;font-size:14px}.list li span{flex:1;min-width:0}.list small{color:var(--mut)}
.log li{display:grid;grid-template-columns:auto auto 1fr;gap:2px 10px;border-bottom:1px solid var(--line);padding:6px 0;font-size:13.5px}
.log .tm{color:var(--mut);font-variant-numeric:tabular-nums}.log .ev{font-weight:700}.log .dt{min-width:0;word-break:break-all}.log .who{grid-column:1/-1;font-size:11.5px;color:var(--mut)}
details summary{cursor:pointer;color:var(--acc);font-size:13.5px;padding:8px 0}
.acts summary{font-weight:700;color:var(--fg);font-size:14px}.acts .list{margin-bottom:6px}
.reload{position:fixed;right:max(14px,env(safe-area-inset-right));bottom:calc(env(safe-area-inset-bottom,0px) + 16px);z-index:5;display:flex;align-items:center;gap:6px;padding:12px 18px;border:0;border-radius:999px;background:var(--acc);color:#fff;font:700 15px/1 system-ui,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.28);cursor:pointer}
.reload:focus-visible{outline:3px solid var(--fg);outline-offset:2px}.reload.busy{opacity:.7}
.updated{font-size:12px;color:var(--mut);margin:0}
.none{margin:0;color:var(--mut);font-size:13.5px;background:var(--card);border:1px dashed var(--line);border-radius:10px;padding:12px}
.vw{display:flex;flex-wrap:wrap;gap:8px}.views{display:flex;gap:0;border:1px solid var(--line);border-radius:10px;overflow:hidden;width:max-content}.views a{padding:7px 13px;font-size:14px;color:var(--fg);text-decoration:none;background:var(--card)}.views a.on{background:var(--fg);color:var(--bg);font-weight:700}
.users{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.user{display:grid;gap:4px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 14px;color:var(--fg);text-decoration:none}
.user .uh{display:flex;justify-content:space-between;align-items:center;gap:8px}.user .id{font-weight:800;font-family:ui-monospace,monospace;font-size:15px}.user .srcl{font-size:12px;color:var(--mut)}
.chip{font-size:12px;font-weight:700;border-radius:999px;padding:2px 10px;white-space:nowrap;background:var(--line);color:var(--fg)}.chip.c2{background:#d9b45a;color:#2a2010}.chip.c3{background:#c0522d;color:#fff}.chip.c4{background:#7a1f1f;color:#fff}
.user .ln{font-size:12.5px;color:var(--mut);margin:0}.user .go{font-size:12.5px;color:var(--acc);text-align:right}
.back{font-size:14px;color:var(--acc);text-decoration:none}
.gs{display:inline-flex;gap:4px;flex-wrap:wrap;vertical-align:middle}.g{font:700 12px/1.2 ui-monospace,monospace;padding:2px 6px;border-radius:6px;background:var(--line);color:var(--fg)}.g small{font-weight:500;margin-left:2px;opacity:.8}
.g.S{background:#7a1f1f;color:#fff}.g.A{background:#c0522d;color:#fff}.g.B{background:#d9b45a;color:#2a2010}.kg{font-size:12px;color:var(--mut);align-self:center}
.rk li{grid-template-columns:52px 1fr 32px}.rk .t{display:flex;gap:4px;flex-wrap:wrap}
.chart{margin:0;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 12px 10px}
${SITES.map((x, i) => `.chart .s${i}{background:${x[2]}}`).join('')}${VISIT.map((x, i) => `.chart .f${i}{background:${x[1]}}`).join('')}@media (prefers-color-scheme:dark){${SITES.map((x, i) => `.chart .s${i}{background:${x[3]}}`).join('')}${VISIT.map((x, i) => `.chart .f${i}{background:${x[2]}}`).join('')}}
.rd{margin:0 0 14px;min-height:72px;display:flex;flex-wrap:wrap;gap:2px 12px;align-items:baseline;align-content:flex-start;font-size:13px;color:var(--mut)}.rd>b{font-size:20px;line-height:1.2;color:var(--fg);flex:1 0 60%}.rd .k b{color:var(--fg)}.rd .k i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px}
.plot{position:relative;height:220px;margin:0 0 24px 26px}.grid,.cols{position:absolute;inset:0}.gl{position:absolute;left:0;right:0;height:1px;background:var(--line)}.gl span{position:absolute;right:calc(100% + 6px);top:-8px;font:11px/16px system-ui,sans-serif;font-variant-numeric:tabular-nums;color:var(--mut)}
.cols{display:flex}.cols button{position:relative;flex:1 1 0;min-width:0;height:100%;padding:0;border:0;background:none;color:inherit;font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;border-radius:3px}.cols button[aria-pressed=true]{background:color-mix(in srgb,var(--fg) 9%,transparent)}.cols button:focus-visible{outline:2px solid var(--acc)}
.st{position:absolute;bottom:0;left:50%;transform:translateX(-50%);width:min(24px,74%);display:flex;flex-direction:column;gap:2px;border-radius:4px 4px 0 0;overflow:hidden}.st i{flex:1 1 0;min-height:0}.thin .st{gap:1px;border-radius:1px 1px 0 0}
.cols button>b{position:absolute;left:0;right:0;font-size:12px;line-height:18px;text-align:center}.cols em{position:absolute;top:calc(100% + 5px);left:50%;transform:translateX(-50%);font:11px/16px system-ui,sans-serif;color:var(--mut);white-space:nowrap}.cols em.e{left:auto;right:0;transform:none}
.chart .lg{font-size:12.5px;display:grid;gap:6px}.chart .lg div{display:flex;flex-wrap:wrap;gap:4px 14px}.chart .lg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px}.chart .lg .z{color:var(--mut)}.chart:not(.m1) .q1,.chart.m1 .q0{display:none!important}
.by{display:flex;align-items:center;gap:6px;margin:0 0 10px;font-size:12.5px;color:var(--mut)}.by button{font:inherit;padding:6px 12px;border:1px solid var(--line);border-radius:999px;background:none;color:var(--fg);cursor:pointer}.by button[aria-pressed=true]{background:var(--fg);color:var(--bg);border-color:var(--fg);font-weight:700}
.chart .lg small{color:var(--mut);font-size:11.5px}
.daysep{font-size:12.5px;font-weight:700;color:var(--acc);margin:10px 0 0;border-bottom:1px solid var(--line);padding-bottom:2px}
</style></head><body><main>
`;
/* 「全員／プレーした人」の切りかえ。画面全体（全体・ユーザー別）に効く */
const playNav = (k, d, view) => { const u = `?key=${k}&days=${d.days}${view}${d.bots ? '&bots=1' : ''}`; return `<nav class="views" aria-label="絞り込み"><a${d.play ? ` href="${u}"` : ' class="on" aria-current="true"'}>全員</a><a${d.play ? ' class="on" aria-current="true"' : ` href="${u}&play=1"`}>プレーした人</a></nav>`; };
const PLAY_NOTE = '<p class="period">プレーした人＝入門、場所、イベント、帰省、ガチャなど、ゲームを進めた記録がある人。日別のグラフと一覧はその日に、ほかの数字は期間内に進めた人です。</p>';
/* phone-first admin page: summary numbers, one card per source (people → how far they got → came back), daily bars, shares, recent log */
function page(d, key) {
  const k = encodeURIComponent(key), n = v => Number(v) || 0;
  const pq = d.play ? '&play=1' : '', bq = (d.bots ? '&bots=1' : '') + pq, who = d.play ? 'プレーした人' : '利用者';
  const tabs = [7, 30, 90].map(x => `<a href="?key=${k}&days=${x}${bq}"${x === d.days ? ' class="on" aria-current="page"' : ''}>${x}日</a>`).join('');
  const by = (rows, f) => Object.fromEntries((rows || []).map(r => [r.src, r]));
  const F = by(d.funnel), R = by(d.retention), B = by(d.basho);
  const tot = { users: 0, fresh: 0, started: 0, shares: 0 };
  for (const s of d.sources) { tot.users += n(s.users); tot.fresh += n(s.new_users); }
  for (const f of d.funnel) tot.started += n(f.started);
  for (const s of d.shares) tot.shares += n(s.shares);
  const kpi = [[who, tot.users, '人'], ['新しく来た人', tot.fresh, '人'], ['入門した人', tot.started, '人'], ['シェア', tot.shares, '回']]
    .map(([l, v, u]) => `<div class="kpi"><span class="kl">${l}</span><span class="kv">${v}<small>${u}</small></span></div>`).join('');
  const steps = [['loaded', '動いた'], ['created', '入門画面'], ['started', '入門'], ['played_basho', '場所'], ['juryo', '十両'], ['makuuchi', '幕内'], ['ozeki', '大関'], ['yokozuna', '横綱']];
  const cards = d.sources.length ? d.sources.map(s => {
    const f = F[s.src] || {}, r = R[s.src], b = B[s.src], base = n(f.users) || n(s.users);
    const st = steps.map(([c, l]) => { const v = n(f[c]); return `<li class="${v ? '' : 'z'}"><span>${l}</span><b>${v}</b><i style="--w:${base ? Math.round(v * 100 / base) : 0}%"></i></li>`; }).join('');
    const ret = r ? `<p class="sub">また来た　翌日 ${pct(n(r.came_next_day), n(r.eligible_next_day))}　7日以降 ${pct(n(r.came_after_7days), n(r.eligible_7days))}</p>` : '';
    const bs = b ? `<p class="sub">場所 ${n(b.basho)}回・1人あたり ${b.per_player}</p>` : '';
    const lab = srcLab(s.src);
    return `<article class="src"><header><div><h3>${esc(s.src)}</h3>${lab ? `<p class="lab">${esc(lab)}</p>` : ''}</div><div class="big">${n(s.users)}<small>人</small></div></header>
      <p class="sub">新しく来た ${n(s.new_users)}人・ゲームが動いた回数 ${n(s.opens)}回</p><ul class="steps">${st}</ul>${ret}${bs}</article>`;
  }).join('') : '<p class="none">まだ記録がありません。ゲームを開いた人がいると、ここに流入元ごとに出ます。</p>';
  const rows = bySite(d.daily, d.since, d.until, d.play), mx = Math.max(1, ...rows.map(r => r.n)), came = rows.filter(r => r.n).reverse();
  const daily = came.length ? `<ul class="bars">${came.map(r => `<li><span class="d">${r.d}</span><span class="bar"><i style="--w:${Math.round(r.n * 100 / mx)}%"></i></span><b>${r.n}</b><span class="t">新規 ${r.f[1]}・再訪 ${r.f[0]}｜${r.v.map((v, i) => v ? SITES[i][1] + ' ' + v : '').filter(Boolean).join('・')}</span></li>`).join('')}</ul>` : '<p class="none">まだ記録がありません。</p>';
  const shares = d.shares.length ? `<ul class="list">${d.shares.map(s => `<li><span>${esc(shareLab(s.detail))}</span><b>${n(s.shares)}回</b><small>${n(s.users)}人</small></li>`).join('')}</ul>` : '<p class="none">まだシェアはありません。昇進・優勝・引退の画面の「この記録をシェアする」で数えます。</p>';
  const RK = {}; for (const r of d.ranks || []) { const b = bp(r.detail); if (!b.div) continue; const x = RK[b.div] || (RK[b.div] = { n: 0, sum: {}, c: {} }); x.n++;
    for (const g of b.gs) { x.sum[g.k] = (x.sum[g.k] || 0) + g.v; x.c[g.k] = (x.c[g.k] || 0) + 1; } }
  const rkMax = Math.max(1, ...Object.values(RK).map(x => x.n));
  const rankSec = Object.keys(RK).length ? `<p class="period">期間内に場所を終えた人の、最後の場所の地位。下は能力の平均（記録がある人だけ）。</p><ul class="bars rk">${DIVS_J.slice().reverse().filter(v => RK[v]).map(v => { const x = RK[v], gs = ['押', '力', '技', '速'].filter(k => x.c[k]).map(k => { const a = Math.round(x.sum[k] / x.c[k]); return { k, g: GRADE(a), v: a }; });
    return `<li><span class="d">${v}</span><span class="bar"><i style="--w:${Math.round(x.n * 100 / rkMax)}%"></i></span><b>${x.n}</b>${gs.length ? `<span class="t">${chips(gs)}</span>` : ''}</li>`; }).join('')}</ul>` : '<p class="none">まだ場所を終えた人がいません。</p>';
  const TYPE = { oshi: '押し相撲', yotsu: '四つ相撲', waza: '技能派' };
  const li = r => `<li><span class="tm">${jst(r.created_at)}</span><span class="ev">${EV_LABEL[r.ev] || esc(r.ev)}</span><span class="dt">${r.ev === 'basho' ? bashoHtml(r.detail) : r.ev === 'land' || r.ev === 'open' ? '' : esc(r.ev === 'promo' ? (PROMO[r.detail] || r.detail) : r.ev === 'share' ? shareLab(r.detail) : ['life', 'kikyo', 'gacha', 'auto', 'tut'].includes(r.ev) ? actLab(r.ev, r.detail) : r.ev === 'love' ? String(r.detail).replace('｜', '：') : r.ev === 'start' ? String(r.detail || '').split('/').map(x => TYPE[x] || x).join('・') : r.detail)}</span><span class="who">${esc(r.src)}・${esc(r.vid)}${r.lang && r.lang !== 'ja' ? '・' + esc(r.lang) : ''}</span></li>`;
  const recent = d.recent.length ? `<ul class="log">${d.recent.slice(0, 15).map(li).join('')}</ul>` + (d.recent.length > 15 ? `<details><summary>もっと見る（${d.recent.length - 15}件）</summary><ul class="log">${d.recent.slice(15).map(li).join('')}</ul></details>` : '') : '<p class="none">まだ記録がありません。</p>';
  return HEAD('横綱への道 利用状況') + `<div class="top"><h1>横綱への道 利用状況</h1><nav class="tabs" aria-label="期間">${tabs}</nav></div>
<div class="vw"><nav class="views" aria-label="表示"><a class="on" aria-current="page">全体</a><a href="?key=${k}&days=${d.days}&view=users${bq}">ユーザー別</a></nav>${playNav(k, d, '')}</div>
<h2>日別の${who}</h2>${siteChart(rows, d.play)}${d.play ? PLAY_NOTE : ''}
<p class="period">${d.bots ? 'ボット・データセンターからの端末も含めています。 <a href="?key=' + k + '&days=' + d.days + pq + '">人だけにする</a>' : 'ボット・データセンターからの端末は除いています。 <a href="?key=' + k + '&days=' + d.days + pq + '&bots=1">含めて見る</a>'}</p>
<p class="updated">${jst(new Date().toISOString())} 時点（日本時間）</p>
<button type="button" class="reload" id="reload" onclick="this.classList.add('busy');this.textContent='更新中…';location.reload()">↻ 更新</button>
<p class="period">${esc(d.since)} 〜 ${esc(d.until)}（日本時間）。人数は端末ごと（同じ人でもスマホとパソコンなら2人）。</p>
<section class="kpis" aria-label="期間の合計">${kpi}</section>
<h2>流入元ごと</h2>${cards}
<h2>いまの番付</h2>${rankSec}
<h2>端末</h2>${(d.devs || []).length ? `<ul class="list">${d.devs.map(x => `<li><span>${esc(x.dev)}</span><b>${n(x.users)}人</b></li>`).join('')}</ul>` : '<p class="none">まだ記録がありません（11/9 から記録）。</p>'}
<h2>日ごとの${who}</h2>${daily}
<h2>シェア</h2>${shares}
<h2>ゲーム内の出来事</h2><p class="none"><a class="back" href="?key=${k}&days=${d.days}&view=acts${bq}">イベントの選択・ガチャ・遊び方の説明などの回数を見る →</a></p>
<h2>最近の記録</h2>${recent}
<div style="height:64px"></div></main></body></html>`;
}

function actsPage(d, key) {
  const k = encodeURIComponent(key), n = v => Number(v) || 0, bq = (d.bots ? '&bots=1' : '') + (d.play ? '&play=1' : '');
  const AG = { tut: '遊び方の説明', life: 'イベントと選んだ答え', kikyo: '帰省のイベント', gacha: 'ガチャ', auto: 'オート', bgm: 'BGMの選択', create: '入門画面', redo: '入門し直し', a2hs: 'ホーム画面に追加の案内' };
  const acts = (d.acts || []).length ? ['create', 'tut', 'life', 'kikyo', 'gacha', 'auto', 'bgm', 'redo', 'a2hs'].filter(e => d.acts.some(a => a.ev === e)).map(e => `<details class="acts"${e === 'tut' || e === 'life' ? ' open' : ''}><summary>${AG[e]}（${d.acts.filter(a => a.ev === e).reduce((t, a) => t + n(a.n), 0)}回）</summary><ul class="list">${d.acts.filter(a => a.ev === e).slice(0, 30).map(a => `<li><span>${esc(['bgm', 'create', 'redo', 'a2hs'].includes(a.ev) ? ({ open: '開いた', quick: 'すぐ始めるで入門', back: '入門せずに戻った', shown: '案内を出した', ok: '追加した', no: '閉じた' }[a.detail] || a.detail) : actLab(a.ev, a.detail))}</span><b>${n(a.n)}回</b><small>${n(a.users)}人</small></li>`).join('')}</ul></details>`).join('') : '<p class="none">まだ記録がありません。イベントで選んだ答え、帰省、ガチャ、オート、遊び方の説明、BGMの選択を数えます。</p>';
  return HEAD('横綱への道 ゲーム内の出来事') + `<div class="top"><h1>ゲーム内の出来事</h1><a class="back" href="?key=${k}&days=${d.days}${bq}">← 全体へ</a></div>
<p class="period">${esc(d.since)} 〜 ${esc(d.until)}（日本時間）${d.play ? '・プレーした人だけ' : ''}</p>
${acts}<div style="height:64px"></div></main></body></html>`;
}

/* ---------- per-user views ---------- */
async function usersData(env, days, bots, play) {
  const until = day(), since = addDays(until, 1 - days), U = [...(await devices(env, since, bots, play)).values()];
  return { since, until, days, bots: !!bots, play: !!play, users: U.sort((a, b) => a.last < b.last ? 1 : -1).slice(0, 300) };
}
/* 恋愛の記録「妻｜幼なじみの遥」→ 表示「妻：幼なじみの遥」（別れたあとは「いまは独り（前：…）」） */
const loveLab = d => { const [a, b] = String(d || '').split('｜'); return a === '別れた' ? 'いまは独り（前：' + esc(b || '') + '）' : '<b>' + esc(a) + '</b>：' + esc(b || ''); };
const TYPE_J = { oshi: '押し相撲', yotsu: '四つ相撲', waza: '技能派' };
const startLab = d => String(d || '').split('/').map(x => TYPE_J[x] || x).join('・');
const stage = u => Number(u.promo) >= 4 ? ['横綱', 'c4'] : Number(u.promo) === 3 ? ['大関', 'c4'] : Number(u.promo) === 2 ? ['幕内', 'c3'] : Number(u.promo) === 1 ? ['十両', 'c2']
  : Number(u.basho) > 0 ? ['場所を戦った', ''] : Number(u.starts) > 0 ? ['入門した', ''] : Number(u.opens) > 0 ? ['動いた', ''] : ['来ただけ', ''];
function usersPage(D, key) {
  const k = encodeURIComponent(key), n = v => Number(v) || 0;
  const pq = D.play ? '&play=1' : '', bq = (D.bots ? '&bots=1' : '') + pq;
  const tabs = [7, 30, 90].map(x => `<a href="?key=${k}&days=${x}&view=users${bq}"${x === D.days ? ' class="on" aria-current="page"' : ''}>${x}日</a>`).join('');
  const list = D.users.length ? `<ul class="users">${D.users.map(u => { const [sl, sc] = stage(u), lab = srcLab(u.src);
    return `<li><a class="user" href="?key=${k}&days=${D.days}&user=${encodeURIComponent(u.vid)}"><div class="uh"><span><span class="id">${esc(String(u.vid).slice(0, 6))}</span> <span class="srcl">${esc(u.src)}${lab ? '（' + esc(lab) + '）' : ''}</span></span><span class="chip ${sc}">${sl}</span></div>
      <p class="ln">初回 ${jst(u.first)}・最後 ${jst(u.last)}・来た日 ${n(u.days)}日</p>
      ${u.love ? `<p class="ln">${loveLab(u.love)}</p>` : ''}
      ${u.dev ? `<p class="ln">端末 ${esc(u.dev)}</p>` : ''}
      ${u.startd ? `<p class="ln">入門：${esc(startLab(u.startd))}</p>` : ''}
      ${u.lastBasho ? `<p class="ln">いまの番付 <b>${esc(bp(u.lastBasho).rank)}</b>（最後の場所 ${esc(bp(u.lastBasho).rec)}）</p>${bp(u.lastBasho).gs.length ? `<p class="ln">${chips(bp(u.lastBasho).gs, bp(u.lastBasho).kg)}</p>` : ''}` : ''}
      <p class="ln">場所 ${n(u.basho)}回・イベント ${n(u.evs)}回${n(u.shares) ? '・シェア ' + n(u.shares) + '回' : ''}${u.lang && u.lang !== 'ja' ? '・' + esc(u.lang) : ''}</p>
      <span class="go">記録を見る →</span></a></li>`; }).join('')}</ul>` : '<p class="none">この期間に来た人はまだいません。</p>';
  return HEAD('横綱への道 ユーザー別') + `<div class="top"><h1>横綱への道 利用状況</h1><nav class="tabs" aria-label="期間">${tabs}</nav></div>
<div class="vw"><nav class="views" aria-label="表示"><a href="?key=${k}&days=${D.days}${bq}">全体</a><a class="on" aria-current="page">ユーザー別</a></nav>${playNav(k, D, '&view=users')}</div>
<p class="period">${D.bots ? 'ボット・データセンターからの端末も含めています。 <a href="?key=' + k + '&days=' + D.days + '&view=users' + pq + '">人だけにする</a>' : 'ボット・データセンターからの端末は除いています。 <a href="?key=' + k + '&days=' + D.days + '&view=users' + pq + '&bots=1">含めて見る</a>'}</p>
<p class="updated">${jst(new Date().toISOString())} 時点（日本時間）・${D.users.length}人（新しく動いた順）</p>
<button type="button" class="reload" onclick="this.classList.add('busy');this.textContent='更新中…';location.reload()">↻ 更新</button>
<p class="period">${esc(D.since)} 〜 ${esc(D.until)} に${D.play ? 'プレーした' : '来た'}人。番号は端末ごとのランダムな番号の先頭6文字です。</p>
${list}<div style="height:64px"></div></main></body></html>`;
}
async function userPage(env, vid, key, days) {
  const k = encodeURIComponent(key), r = await env.DB.prepare('SELECT created_at, src, ev, detail, lang FROM events WHERE vid = ?1 ORDER BY id DESC LIMIT 2000').bind(vid).all(), rows = r.results || [];
  const prof = ((await env.DB.prepare('SELECT dev FROM users WHERE vid = ?1').bind(vid).all()).results || [])[0] || {};
  const u = { promo: 0, basho: 0, starts: 0, opens: 0 };
  for (const x of rows) { if (x.ev === 'basho') u.basho++; if (x.ev === 'start') { u.starts++; u.startd = u.startd || x.detail; } if (x.ev === 'open') u.opens++; if (x.ev === 'promo') u.promo = Math.max(u.promo, { juryo: 1, makuuchi: 2, ozeki: 3, yokozuna: 4 }[x.detail] || 0); }
  const [sl, sc] = stage(u), src = rows.length ? rows[rows.length - 1].src : '', lab = srcLab(src);
  let lastDay = '', items = '';
  for (const x of rows) { const dd = jst(x.created_at).split(' ')[0]; if (dd !== lastDay) { if (items) items += '</ul>'; items += `<p class="daysep">${dd}</p><ul class="log">`; lastDay = dd; }
    const det = x.ev === 'promo' ? (PROMO[x.detail] || x.detail) : x.ev === 'share' ? shareLab(x.detail) : ['life', 'kikyo', 'gacha', 'auto', 'tut'].includes(x.ev) ? actLab(x.ev, x.detail) : x.ev === 'start' ? startLab(x.detail) : x.detail;
    items += `<li><span class="tm">${jst(x.created_at).split(' ')[1]}</span><span class="ev">${EV_LABEL[x.ev] || esc(x.ev)}</span><span class="dt">${x.ev === 'basho' ? bashoHtml(x.detail) : x.ev === 'land' || x.ev === 'open' ? '' : x.ev === 'love' ? esc(String(x.detail).replace('｜', '：')) : esc(det)}</span></li>`; }
  if (items) items += '</ul>';
  return HEAD('横綱への道 ' + esc(String(vid).slice(0, 6))) + `<div class="top"><h1>端末 ${esc(String(vid).slice(0, 6))}</h1><a class="back" href="?key=${k}&days=${days}&view=users">← ユーザー別へ</a></div>
<button type="button" class="reload" onclick="this.classList.add('busy');this.textContent='更新中…';location.reload()">↻ 更新</button>
<article class="src"><header><div><h3>${esc(src)}</h3>${lab ? `<p class="lab">${esc(lab)}</p>` : ''}</div><span class="chip ${sc}">${sl}</span></header>
${rows.find(x => x.ev === 'love') ? `<p class="sub">${loveLab(rows.find(x => x.ev === 'love').detail)}</p>` : ''}
${prof.dev ? `<p class="sub">端末 ${esc(prof.dev)}</p>` : ''}
<p class="sub">記録 ${rows.length}件・場所 ${u.basho}回${u.startd ? '・入門：' + esc(startLab(u.startd)) : ''}</p>
${rows.length ? `<p class="sub">初回 ${jst(rows[rows.length - 1].created_at)}・最後 ${jst(rows[0].created_at)}（日本時間）</p>` : ''}</article>
<h2>記録（新しい順）</h2>${items || '<p class="none">記録がありません。</p>'}<div style="height:64px"></div></main></body></html>`;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url), origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (url.pathname === '/e' && request.method === 'POST') {
      if (!ORIGIN_RE.test(origin)) return new Response(null, { status: 204 }); // 自分のサイト以外からは記録しない
      let b = {};
      try { b = JSON.parse((await request.text()).slice(0, 2000) || '{}'); } catch (e) {}
      const ev = clean(b.ev, 16);
      const vid = clean(b.vid, 40);
      if (EVENTS.has(ev) && /^[a-z0-9-]{8,40}$/i.test(vid)) {
        const src = /^[a-z0-9_.:-]{1,40}$/i.test(String(b.src || '')) ? normSrc(String(b.src).toLowerCase()) : 'other';
        const now = new Date();
        ctx.waitUntil(env.DB.prepare('INSERT INTO events (vid, src, ev, detail, lang, created_at, day) VALUES (?1,?2,?3,?4,?5,?6,?7)')
          .bind(vid, src, ev, ev === 'land' || ev === 'open' ? devSum(request) : clean(b.detail, 60), clean(b.lang, 5), now.toISOString(), day(now)).run().catch(e => console.log('insert failed', e && e.message)));
        // プロフィール：来た・動いたときに端末の情報を最新にする（1端末1行）
        if (ev === 'land' || ev === 'open') ctx.waitUntil(env.DB.prepare(`INSERT INTO users (vid, src, dev, first_at, last_at) VALUES (?1,?2,?3,?4,?4)
            ON CONFLICT(vid) DO UPDATE SET dev = excluded.dev, last_at = excluded.last_at`).bind(vid, src, devSum(request), now.toISOString()).run().catch(e => console.log('user upsert failed', e && e.message)));
      }
      return new Response(null, { status: 204, headers: cors(origin) });
    }
    if (url.pathname === '/admin' || url.pathname === '/stats') {
      const key = url.searchParams.get('key') || '';
      if (!env.ADMIN_KEY || key !== env.ADMIN_KEY) return new Response('合言葉がちがいます', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      const days = Math.min(365, Math.max(1, parseInt(url.searchParams.get('days') || '30', 10) || 30));
      const H = { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } };
      const hit = MEMO.get(url.search); if (hit && Date.now() - hit.t < 20e3 && url.pathname === '/admin') return new Response(hit.html, H);
      try {
      const html = await adminHtml(env, url, key, days); if (url.pathname === '/stats') return Response.json(await stats(env, days, url.searchParams.get('bots') === '1', url.searchParams.get('play') === '1'));
      if (MEMO.size > 50) MEMO.clear(); MEMO.set(url.search, { t: Date.now(), html }); return new Response(html, H);
      } catch (e) { const m = String(e && e.message || e), lim = /exceeded|limit/i.test(m);
        return new Response(HEAD('横綱への道 利用状況') + `<h1>利用状況を読み込めませんでした</h1><p class="none">${lim ? 'データベース（Cloudflare D1 の無料枠）の1日に読める量の上限に達しています。日本時間の朝9時（UTC 0時）に戻ります。' : esc(m.slice(0, 200))}</p></main></body></html>`, { status: 503, headers: H.headers }); }
    }
    return new Response('not found', { status: 404 });
  },
};
async function adminHtml(env, url, key, days) {
      if (url.pathname === '/stats') return '';
      if (url.searchParams.get('user')) return await userPage(env, url.searchParams.get('user').slice(0, 40), key, days);
      const bots = url.searchParams.get('bots') === '1', play = url.searchParams.get('play') === '1';
      if (url.searchParams.get('view') === 'users') return usersPage(await usersData(env, days, bots, play), key);
      if (url.searchParams.get('view') === 'acts') return actsPage(await actsData(env, days, bots, play), key);
      return page(await stats(env, days, bots, play), key);
}
