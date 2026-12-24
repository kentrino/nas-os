# 管理 Mac のユーザー権限がそのまま mars の root 権限になる

**未着手（2026-12-24 時点）** / 優先度: 中

管理 Mac（`antares`）には、`mars` の root に到達できる資格情報が、ユーザー権限のプロセスから追加の確認なしに使える形で置かれている。この Mac で動く任意のプロセス（依存パッケージ、開発ツール、エージェント）が侵害されると、`mars` の root まで届く。

## 現状

- root 用の SSH 秘密鍵 `~/.ssh/mars_root` にパスフレーズがない。

  ```console
  $ ssh-keygen -y -P '' -f ~/.ssh/mars_root >/dev/null && echo "no passphrase"
  no passphrase
  ```

  [scripts/mars.ts](../../scripts/mars.ts) は `BatchMode=yes` でこの鍵を使うので、`mise run ssh` はプロンプトなしで root のコマンドを実行する。
- `gh` のトークンは `repo` スコープを持つ。`main` に書き込めるので、[auto-update-sensitive-paths.md](auto-update-sensitive-paths.md) の経路で root に到達できる。

  ```console
  $ gh auth status
  - Token scopes: 'admin:public_key', 'gist', 'read:org', 'repo'
  ```

- 本番用の age 秘密鍵 `secrets/sops.key` は Mac にある（[鍵の運用](../keys.md)）。リポジトリは公開なので、この鍵があれば履歴上の全シークレット（パスワードハッシュ、SMB パスワード、Cloudflare トークン）を復号できる。
- `mise run check` は [migrate/](../../migrate/) の `pnpm check` を実行し、npm の依存パッケージがこの Mac のユーザー権限で動く。直接依存はバージョン固定で、インストールスクリプトは `esbuild` だけを許可している（[migrate/package.json](../../migrate/package.json)）。

## 解決と判断できる状態

- Mac 上のユーザー権限のプロセスが、運用者の明示的な操作（パスフレーズ入力、タッチ、承認）なしに `mars` の root でコマンドを実行できない。
- 日常の開発で使う GitHub トークンだけでは、`mars` に適用されるコミットを作れない。

## 未決事項

- root 鍵をどう保護するか。候補はパスフレーズと `ssh-agent`、ハードウェアキー、Secure Enclave。`mise run` の各コマンドが非対話で動く前提をどこまで保つか。
- `gh` のトークンを、このリポジトリに書き込めない権限に絞るか。
- `secrets/sops.key` を常時 Mac に置くか、必要なときだけ取り出す保管場所に移すか。

## 関連ファイル

- [scripts/mars.ts](../../scripts/mars.ts) — SSH の呼び出し方
- [docs/keys.md](../keys.md) — 鍵の配置
- [migrate/package.json](../../migrate/package.json) — Mac 上で実行される依存
