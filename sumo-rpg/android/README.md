# 横綱への道 Android アプリ（Google Play 用）

公開サイト https://yokozuna-sumo.pages.dev/ を Chrome で全画面表示する TWA（Trusted Web Activity）。ゲーム本体はアプリに入っていないので、いつもの ZIP を公開すればアプリの中身も新しくなる。アプリの再提出が要るのは、アイコン・名前・targetSdk などを変えるときだけ。

- パッケージ名 `dev.pages.yokozunasumo`（公開後は変更できない）。起動 URL は `/?from=android`（管理画面では「Android アプリ」）
- 署名のアップロード鍵は、このリポジトリが公開なので **コミットしない**。プロジェクトの共有フォルダ `android-release/` にある
- 全画面になる条件: サイトの `/.well-known/assetlinks.json`（`web/.well-known/`）に署名の SHA-256 が載っていること。Google Play から配るアプリは Google の「アプリ署名鍵」で署名し直されるので、初回アップロード後に Play Console の値を **追加** する（今の値も残す）。載っていないと上にアドレスバーが出る
- セーブデータは Chrome と共通（同じ端末の Chrome で遊んでいた人は続きから遊べる）

## ビルド
JDK 17 以上、Gradle 8.14、Android SDK 36。

    ANDROID_HOME=... YKZ_KEYSTORE_PROPERTIES=/path/to/keystore.properties gradle bundleRelease assembleRelease

出力: `app/build/outputs/bundle/release/app-release.aab`（Play に出す）、`apk/release/app-release.apk`（手元で試す）。出すたびに `versionCode` を 1 増やす。

## 後から収益化するとき
アプリ内課金は Google Play Billing（androidbrowserhelper の billing ライブラリ + Digital Goods API）を足せる。購入の確認用にサーバーが要る。
