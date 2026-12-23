# 定期的なセキュリティ更新と安全な自動適用

**未着手（2026-12-24 時点）** / 優先度: 高

NixOS 26.11 へのアップグレードは完了しているが、定期的なパッケージ・セキュリティ更新と NAS 側への適用フローが未構築。

`mars` は UGOS 互換の独自カーネルモジュール（`ext4-ugos`）と Git 管理外の `nixos/hosts/mars/os-device.local` を使用しているため、無条件の `system.autoUpgrade` や自動再起動は避け、検証と手動承認を挟む構成にする。

## 想定フロー

```text
週次で flake.lock 更新 PR を自動作成
  ↓
CI で NixOS フルビルド・セキュリティ回帰テストを検証
  ↓
手動レビュー・マージ
  ↓
mars の systemd timer が main を取得・コミット署名検証・ビルド
  ↓
変更種別に応じて次回起動用に登録（boot）または適用
  ↓
通知 → 再起動が必要な場合は手動再起動
```

## 対応項目

- [ ] GitHub Actions で週次の `flake.lock` 更新 PR を自動作成する
- [ ] GitHub Actions 自体のアクション依存関係（`.github/workflows/`）を定期更新する仕組み（Dependabot 等）を導入する
- [ ] `mars` 側に更新を取得・検証・適用する systemd timer を構築する（`os-device.local` を維持しつつ、`boot` モード中心で安全に反映する）
- [ ] `mars` 側で信頼済み署名鍵によるコミット署名検証を必須化する（GitHub アカウント侵害時の root 権限奪取対策）
- [ ] 更新の成功・失敗および再起動待ちを通知する（[monitoring-and-alerts.md](monitoring-and-alerts.md) と連携）
- [ ] 古い NixOS 世代の自動削除と Nix ストア GC を設定する

## 適用ポリシーの目安

- 通常のパッケージ更新・カーネル / initrd 更新: 次回起動用に自動登録（`boot`）し、手動再起動
- SSH・Tailscale・Firewall・ストレージ設定・NixOS メジャーリリース変更: 自動適用せず手動適用
- ビルド失敗・署名検証失敗時: 現状維持して通知
