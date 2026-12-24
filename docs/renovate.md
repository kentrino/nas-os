# 依存関係の更新

[Renovate](../.github/workflows/renovate.yml) は毎週月曜 04:00 JST に既定ブランチで実行する。手動実行も可能。実行する Renovate 自体は `nixos/flake.lock` の nixpkgs で固定する。

## 初回設定

Kentrino Bot（App ID 4553309）をこのリポジトリにインストールする。[Renovate の GitHub App 権限一覧](https://docs.renovatebot.com/modules/platform/github/#running-as-a-github-app) に従い、Checks、Commit statuses、Contents、Issues、Pull requests、Workflows は Read and write、Dependabot alerts と Metadata は Read にする。

Actions variable `KENTRINO_BOT_APP_ID` に App ID、Actions secret `KENTRINO_BOT_PRIVATE_KEY` に PEM 秘密鍵を登録する。秘密鍵は共有 App の全導入先に影響し得るため、アクセスを制限する。ワークフローは実行ごとにこのリポジトリ用の短命なトークンを発行し、Renovate の環境変数 `RENOVATE_TOKEN` に渡す。初回は Actions から手動実行し、PR で CI が動くことを確認する。

## レビュー

- [更新設定](../renovate.json) では通常14日、Nix は7日経過した候補を対象にする。自動マージは無効。公開日時が不明な候補は保留する。推移依存のすべてに待機期間が適用される保証はない。
- GitHub Actions の参照は40桁のコミット SHA とリリースタグのコメントを維持する。CI と同じ検査は `mise run actions:lint` で実行できる。`mise run actions:update` は待機期間を経由しない。
- Nix のブランチ参照は公開日時が得られず保留されることがある。固定 URL の rex は検出対象外。これらは上流の履歴と配布元を確認して手動で更新する。全入力を一括更新する lock file maintenance は無効。
- NAS の flake.lock、dev-tools.nix、mise.toml、mise.lock の変更は [手動適用手順](../AGENTS.md) に従う。この判定を導入する初回も手動適用が必要。反映後は `mise run ssh -- systemctl status mars-mise.service` で kentrino 用のインストール結果を確認する。
