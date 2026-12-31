# 利用状況の記録と管理画面

「横綱への道」の公開サイト（yokozuna-sumo.pages.dev）で、どこから来た人が、どこまで遊んでいるかを記録して、管理画面で見る。

## 記録するもの（個人情報なし）
- 端末ごとのランダムな番号（ゲームが localStorage に作る。名前・IP・セーブデータは送らない）
- 最初に来たときの流入元：`?from=` の値（甲子園台帳のバナーは `kokoshinro`）→ なければ参照元のサイト名（例 `kokoshinro.com`）→ どちらもなければ `direct`
- 出来事：`open`（開いた）、`start`（入門）、`basho`（場所を終えた：段と勝敗）、`promo`（juryo / makuuchi / ozeki / yokozuna）、`retire`（引退：最高位）、`lang`（言語の切りかえ）、`share`（シェア：場面／sheet か x）
- SNS の参照元は Worker が SNS 名にまとめる（`t.co`→`x`、`l.instagram.com`→`instagram`、`lm.facebook.com`→`facebook` など）。LINE や Instagram のアプリ内ブラウザは参照元を送らないことが多く、`direct` に入る
- SNS に投稿するリンクには `?from=` を付けると確実：`?from=x`／`ig`／`line`／`tiktok`、投稿ごとなら `?from=x_1110` のように `_` で後ろに足す（管理画面では「X・1110」と出る）
- ゲーム内のシェアから来た人は `share`（スマホの共有）／`share_x`（X）
- 送るのは公開サイトで動いているときだけ。タイトル画面の下に、記録していることを表示している

## 構成
| もの | 内容 |
|---|---|
| ゲーム（game.html の `LOG(...)`） | 出来事を `https://yokozuna-hit.j2prco.workers.dev/e` に送る（sendBeacon） |
| Worker `yokozuna-hit`（`worker.js`） | 受け取って D1 に保存（`ctx.waitUntil`）。`/admin?key=…` で管理画面、`/stats?key=…` で JSON |
| D1 `yokozuna-analytics`（ID `68feff66-e5fd-4699-a5d1-6162e0d46689`） | 表 `events`（`schema.sql`）。作成済み |

## Worker の公開（まだ）
- 名前：`yokozuna-hit`（ゲームの送り先がこの名前）
- コード：`worker.js`
- バインディング：D1 `yokozuna-analytics` を変数名 `DB` で
- シークレット：`ADMIN_KEY`（管理画面の合言葉）
- コマンドの場合：このフォルダで `npx wrangler deploy` → `npx wrangler secret put ADMIN_KEY`（`wrangler.toml` 用意済み）

## 見方
- 管理画面の一番上は日別の利用者のグラフ。流入元をサイト単位（甲子園台帳・X・Instagram・無料ゲームnet・四股名メーカー・ダイレクト・その他）にまとめて積み上げる。まとめ方は `worker.js` の `SITES` と `siteOf`。四股名メーカーのページを見ただけの記録（`shikona_page…`）は数えない
- 「プレーした人」（`&play=1`）は、来た・動いただけでなく、入門・場所・イベント・帰省・ガチャなどの記録（`PLAY_SQL`）がある端末。日別のグラフと一覧はその日に、ほかの数字は期間内に記録があるかで絞る。グラフの色分けは「流入元」と「新規・再訪」を切りかえられる。新規はその日に初めて来た端末、再訪は前の日までに来たことがある端末
- 管理画面：`https://yokozuna-hit.j2prco.workers.dev/admin?key=（ADMIN_KEY）`（過去7日／30日／90日を切りかえ）
  - 流入元ごとの人数、どこまで遊んだか（入門・場所・十両・幕内・大関・横綱）、また来たか（翌日／7日以降）、1人あたりの場所数、日ごとの利用者、最近の記録
- 読み取りの節約：D1 の無料枠は1日500万行。ダッシュボードは日ごとのまとめ（表 `dd`）と今日の記録だけを読む。集計を足すときも `events` の全体を読まない
- SQL で見る：`queries.sql`

記録できるのは公開したあとから。人数は端末ごとなので、同じ人がスマホとパソコンで遊ぶと2人と数える。
