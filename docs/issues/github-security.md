# GitHub リポジトリとアカウントのセキュリティ保護

**未着手（2026-12-24 時点）** / 優先度: 高

Secret Scanning、Push Protection、GitHub Actions の読み取り専用権限（`contents: read`）、Gitleaks、`.github/ci/security.nix` によるセキュリティ回帰テストは導入済み。一方で、`main` ブランチの保護や Dependabot が未設定のまま残っている。

特に今後 NAS 側の自動更新を導入する場合、GitHub アカウント侵害から `main` への悪意ある NixOS 設定混入がそのまま `mars` の root 権限奪取につながるため、先に保護を固めておく必要がある。

## 現状

- `main` ブランチ保護 / Rulesets: 未設定（`infra` リポジトリの Pulumi `packages/github-kentrino` に管理定義を追加済みだが未適用、`requireSignedCommits` と `requiredStatusChecks` も未反映）
- Dependabot Alerts / Automated Security Fixes: 無効
- CI 並列化と `lint.sh` の修正: PR #1 で対応中

## 対応項目

- [ ] `main` ブランチ保護 / Rulesets を有効化する（PR 必須、Force Push 禁止、ブランチ削除禁止）
- [ ] 署名済みコミットを必須化する（`requireSignedCommits: true`）
- [ ] PR #1 マージ後に CI の必須ステータスチェック（`requiredStatusChecks`）を設定する
- [ ] Dependabot Vulnerability Alerts および Dependabot Security Updates を有効化する
- [ ] GitHub アカウントの二要素認証（2FA）・パスキー設定を確認する（Tailscale の認証元保護も兼ねる）

## 検討事項

- リポジトリを Public のまま維持するか Private にするか判断する（Public 維持の場合は、環境固有情報の分離方針と自動デプロイ時のコミット署名検証をセットで運用する）
