# レスキュー ISO の取得

Bun、GitHub CLI（認証済み）、age、shasum と [レスキュー鍵](../docs/keys.md) を用意し、リポジトリ直下で実行する。

```sh
bun install --cwd p2-rescue-download --frozen-lockfile
bun run --cwd p2-rescue-download download
```

GitHub Actions から最新の `mars-rescue` を取得し、SHA-256 を確認して `secrets/rescue.key` で復号する。成功時のみ `p2-rescue-download/mars-rescue.iso` を置き換える。ISO と一時ファイルは Git 管理外。

成果物の保存期間は 1 日。期限切れの場合は [ビルド手順](../p1-rescue-usb/README.md) に従って再生成する。
