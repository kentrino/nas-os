[English](README.md)

# Phase 2 — レスキュー ISO の取得

Pleiades を使う場合は [専用 USB の作成と直接バックアップ](../usb/README.ja.md) に従う。Etcher で書き込むと Backup 領域も消える。

Node.js 24 と pnpm、GitHub CLI（認証済み）、age、shasum と [レスキュー鍵](../../../docs/keys.md) を用意し、リポジトリ直下で実行する。

```sh
./install-script/src/mars.ts download
```

GitHub Actions から最新の `mars-rescue` を取得し、SHA-256 を確認して `secrets/rescue.key` で復号する。成功時のみ `install-script/src/download/mars-rescue.iso` を置き換える。ISO と一時ファイルは Git 管理外。

成果物の保存期間は 1 日。期限切れの場合は [ビルド手順](../../../p1-rescue-usb/README.ja.md) に従って再生成する。

## USB への書き込み

信頼できるビルドが最新であることを確認する。復号した ISO を balenaEtcher などで USB に書き込む。対象は消去されるため、デバイスと容量を照合する。[Phase 1 の起動手順](../../../p1-rescue-usb/README.ja.md) で SSH ホスト鍵を照合してから [Phase 3](../backup/README.ja.md#disk) に進む。
