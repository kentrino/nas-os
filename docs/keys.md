# age 鍵の管理

リポジトリ直下の `secrets/` は Git 管理外。ディレクトリは 700、秘密鍵は 600 にし、2 本とも別の安全な場所にバックアップする。Git の clone では復元できない。

| 用途 | 秘密鍵ファイル | 配置先 |
| --- | --- | --- |
| レスキュー用 `RESCUE_AGE_KEY` | `secrets/rescue.key` | Mac と GitHub Actions Secrets |
| 本番用 `SOPS_AGE_KEY` | `secrets/sops.key` | 現在は Mac のみ。本番導入時に NAS の sops-nix に設定する |

## レスキュー USB

[ビルドスクリプト](../install-script/src/build/index.ts) はレスキュー鍵で SOPS の暗号文を復号する。Nix に渡すのはビルド定義と SSH 公開鍵だけ。SSH 公開鍵は Nix ストアと USB から読めるため、ビルド結果を公開キャッシュに送らない。SSH 秘密鍵 `~/.ssh/mars` は Mac に保管する。

同じ age 鍵から公開鍵を導出して ISO を暗号化する。Actions にアップロードするのは暗号化済み ISO とそのチェックサムだけ。成果物をダウンロードできても、復号にはレスキュー鍵が必要になる。GitHub Actions もこの鍵を扱うため、信頼できるブランチのワークフローだけを実行する。

以下はリポジトリ直下で実行する。リモートを確認してから、鍵ファイルの内容を GitHub に登録する。

```sh
gh repo view --json nameWithOwner
gh secret set RESCUE_AGE_KEY < secrets/rescue.key
```

鍵の交換時は新しい公開鍵で SSH 公開鍵を再暗号化し、GitHub Secret も更新して再ビルドする。過去の ISO の復号には当時の秘密鍵が必要。手順は [レスキュー USB](../p1-rescue-usb/README.md) を参照。

## 本番 NAS

パスワードやトークンの暗号化には `age-keygen -y secrets/sops.key` で得られる公開鍵を使う。本番導入時に秘密鍵を NAS の Nix ストア外へ安全に配置し、sops-nix の `sops.age.keyFile` にその絶対パスを指定する。レスキュー用の Actions、ISO、USB には渡さない。

SOPS の環境変数 `SOPS_AGE_KEY` は秘密鍵の内容を受け取る。ローカルでファイルを指定する場合は、コマンドごとに `SOPS_AGE_KEY_FILE="$PWD/secrets/sops.key"` を設定する。

## 本番の緊急 SSH 鍵

[Phase 4](../install-script/src/install/README.ja.md) の導入前に、Mac で `ssh-keygen -t ed25519 -f secrets/mars-recovery` を実行してパスフレーズを設定する。既存ファイルを上書きしない。秘密鍵を Git、Nix ストア、NAS に入れない。インストール時に公開鍵だけを `/var/lib/mars-recovery/authorized_keys` に配置する。

SOPS の復号は専用の systemd サービスで実行する。緊急鍵は SOPS から独立した root ログイン用なので、安全に保管し、失効時は NAS の登録も削除する。
