# 定期的なセキュリティ更新と安全な自動適用

**実装済み・未適用（2026-12-24 時点）** / 優先度: 高

リポジトリ側の実装（NixOS モジュール・署名鍵・SOPS シークレット・GitHub Actions・Dependabot・GC 設定）は完了。`mars` への `mise run stage` / `apply` および動作検証が残り。

`mars` は UGOS 互換の独自カーネルモジュール（`ext4-ugos`）と Git 管理外の `nixos/hosts/mars/os-device.local` を使用しているため、無条件の `system.autoUpgrade` や自動再起動は避け、検証と手動承認を挟む構成にする。

## 想定フロー

```text
週次で flake.lock 更新 PR を自動作成
  ↓
CI で NixOS フルビルド・セキュリティ回帰テストを検証
  ↓
手動レビュー・マージ
  ↓
GitHub Actions が ntfy.sh（トリガー専用トピック）へ POST
  ↓
mars の常駐リスナー（外向き SSE）が受信し、更新サービスを起動
  （※ 取りこぼし保険として低頻度の systemd timer も併用）
  ↓
HEAD の SHA 変化確認 → main 取得 → コミット署名検証 → ビルド
  ↓
変更種別に応じて次回起動用に登録（boot）または適用
  ↓
通知 → 再起動が必要な場合は手動再起動
```

## 対応項目

- [x] GitHub Actions で週次の `flake.lock` 更新 PR を自動作成する
- [x] GitHub Actions 自体のアクション依存関係（`.github/workflows/`）を定期更新する仕組み（Dependabot 等）を導入する
- [x] 更新トリガー用の `ntfy.sh` トピックを発行し、GitHub Actions Secret（`NTFY_OS_UPDATE_TRIGGER_TOPIC`）と `mars` の SOPS（例: `nixos/hosts/mars/ntfy-trigger.sops.json`）に登録する（アラート通知用トピックとは分離する）
- [x] `main` の CI 成功後に `ntfy.sh` へ起動ノックを送信するステップを GitHub Actions に追加する
- [x] `mars` 側（例: `nixos/modules/services/auto-update.nix`）に以下を構築する（`os-device.local` を維持しつつ、`boot` モード中心で安全に反映する）
  - `mars-update-listener.service`: `curl`（外向き SSE）で常駐し、受信時に本体を `start` するだけ
  - `mars-auto-update.service`（`Type=oneshot`）: クールダウン確認 → `git ls-remote` で SHA 変化確認 → `git fetch` → 署名検証 → 祖先・変更パス検証 → 適用 → 通知
  - `mars-auto-update.timer`: SSE 切断時の取りこぼし拾い上げ用フォールバック（1日1回など）
- [x] `mars` 側で信頼済み署名鍵によるコミット署名検証を必須化する（運用者本人の GPG 鍵と GitHub `web-flow.gpg` 鍵の両方を許可する設計。週次 `flake.lock` PR を GitHub Web UI からマージできる運用性を優先し、GitHub アカウント侵害時の防御範囲が狭まるトレードオフを明示的に許容する。SSE メッセージ自体は起動ノックとしてのみ扱い、トピック漏洩時の任意コード実行を防ぐ）
- [x] 更新の成功・失敗および再起動待ちを通知する（[monitoring-and-alerts.md](monitoring-and-alerts.md) と連携）
- [x] 古い NixOS 世代の自動削除と Nix ストア GC を設定する
- [ ] `mars` へ `mise run stage` / `apply` して実機で動作検証する

## 適用ポリシーの目安

- 通常のパッケージ更新・カーネル / initrd 更新: 次回起動用に自動登録（`boot`）し、手動再起動
- SSH・Tailscale・Firewall・ストレージ設定・NixOS メジャーリリース変更: 自動適用せず手動適用
- ビルド失敗・署名検証失敗時: 現状維持して通知
