// 毎日の数字：Cloudflare の接続（execute）にこのまま渡す。読むだけ。直近7日とその前の28日を、初めて来た国内の端末で数える（ボットと四股名メーカーのページは除く）
async () => {
  const q = s => cloudflare.request({ method: "POST", path: `/accounts/${accountId}/d1/database/68feff66-e5fd-4699-a5d1-6162e0d46689/query`, body: { sql: s } }).then(r => r.result[0].results);
  // worker.js の BOT_ORG と同じ一覧
  const org = ['Amazon', 'Google LLC', 'Meta Platforms', 'Microsoft', 'Palo Alto', 'M247', 'VPN', 'OVH', 'DigitalOcean', 'Hetzner', 'Akamai', 'Cloudflare', 'Anthropic', 'INCUBATEC', 'code200', 'Linode', 'Oracle', 'Alibaba', 'Tencent', 'Contabo', 'Vultr', 'Leaseweb', 'Datacamp', 'Zscaler'];
  const good = `SELECT vid FROM users WHERE dev LIKE '%｜JP｜%' AND NOT (dev LIKE '自動%' OR dev LIKE '%｜CDN' OR ${org.map(o => `dev LIKE '%｜%｜%${o}%'`).join(' OR ')})`;
  const p = `WITH p AS (SELECT vid, MIN(src) src, MIN(day) d0, MAX(ev='open') o, MAX(ev='start') s, SUM(ev='basho') nb, MAX(ev='share') sh, COUNT(DISTINCT day) days FROM events WHERE vid IN (${good}) AND src NOT LIKE 'shikona_page%' GROUP BY vid)`;
  const cols = "COUNT(*) 来た, SUM(o) 起動, SUM(s) 入門, SUM(nb>=1) 場所, SUM(nb>=10) 場所10以上, SUM(days>=2) 別の日にも, SUM(sh) シェア", d = n => `date('now','+9 hours','-${n} days')`;
  return {
    直近7日: await q(`${p} SELECT ${cols} FROM p WHERE d0 >= ${d(6)}`), その前の28日: await q(`${p} SELECT ${cols} FROM p WHERE d0 BETWEEN ${d(34)} AND ${d(7)}`),
    流入元別7日: await q(`${p} SELECT src, COUNT(*) 来た, SUM(s) 入門 FROM p WHERE d0 >= ${d(6)} GROUP BY src ORDER BY 2 DESC`),
    最初の画面の改善: await q(`${p} SELECT COUNT(*) 来た, SUM(s) 入門 FROM p WHERE src LIKE 'kokoshinro%' AND d0 >= '2026-12-28'`),
    シェアの改善: await q(`SELECT COUNT(DISTINCT CASE WHEN ev='promo' THEN vid END) 昇進した端末, COUNT(DISTINCT CASE WHEN detail LIKE 'シェアを押した%' THEN vid END) 押した端末, COUNT(DISTINCT CASE WHEN ev='share' THEN vid END) シェアした端末 FROM events WHERE vid IN (${good}) AND day >= '2026-12-29'`), // 9番の公開日に合わせる
    四股名メーカー7日: await q(`SELECT ev, COUNT(DISTINCT vid) n FROM events WHERE src LIKE 'shikona_page%' AND vid IN (${good}) AND day >= ${d(6)} GROUP BY ev`),
    エラー2日: await q(`SELECT day, detail, COUNT(*) n, COUNT(DISTINCT vid) 端末 FROM events WHERE ev='err' AND day >= ${d(1)} GROUP BY day, detail`) };
}
