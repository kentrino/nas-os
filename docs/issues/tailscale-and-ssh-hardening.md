# Tailscale と SSH・SMB のハードニング

**未着手（2026-12-24 時点）** / 優先度: 中

Tailscale 導入、LAN からの SSH・SMB 遮断、SSH の管理 Mac（`antares`）限定、公開鍵認証のみ、`sudo` のパスワード必須化は完了している。一方で、Tailscale 管理面・SSH の詳細設定・SMB 署名に追加のハードニング余地が残っている。

## 現状の確認ポイント

- [nixos/modules/services/access.nix](../../nixos/modules/services/access.nix): `root` と `kentrino` が同じ公開鍵（`mars-admin`）を共有しており、秘密鍵漏洩時に `sudo` パスワードを迂回して直接 `root` ログインできる。また、SSH 転送機能の無効化が未設定。
- [nixos/modules/networking/default.nix](../../nixos/modules/networking/default.nix): `80,443,445` は Tailscale 全体に開放しており、家族端末と管理端末のアクセス範囲を Tailscale Grants 側でも絞る余地がある。
- [nixos/modules/services/samba.nix](../../nixos/modules/services/samba.nix): SMB 署名は必須化されていない。また [.github/ci/security.nix](../../.github/ci/security.nix) の `guest ok == "no"` 検証対象に `family` / `personal` 共有を追加できる。
- Tailscale 鍵の有効期限: `antares` / `mars` ともに **2027-06-21** に期限切れ予定。管理経路が Tailscale のみのため、期限切れで締め出されない対策が必要。

## 対応項目

### Tailscale

- [ ] Tailscale 管理画面で **Device Approval**（新規端末の承認制）を有効化する
- [ ] Tailscale **Grants (ACL)** を確認・設定し、SSH（22）は管理 Mac のみ、SMB / HTTPS も必要最小限の端末・ユーザーに制限する
- [ ] Tailscale 鍵の有効期限対策を決める（`mars` のみ期限無効化するか、期限前通知を入れて定期更新する）

### SSH

- [ ] `root` と `kentrino` で SSH 鍵を分離する（または `PermitRootLogin = "no"` にしてリモート `sudo` 運用へ移行するかを判断する）
- [ ] 不要な SSH 転送機能を無効化する（`AllowAgentForwarding = false`, `AllowTcpForwarding = false`, `X11Forwarding = false`, `PermitTunnel = false`）

### SMB・メディア分離

- [ ] Tailscale 経由の SMB 転送速度を計測し、`"server signing" = "mandatory"` の有効化を検討する
- [ ] `.github/ci/security.nix` のチェック対象に `family` / `personal` 共有の `guest ok = "no"` 検証を追加する
- [ ] （任意）Immich の誤共有やバグによる露出を完全に防ぎたい場合、`kentrino` の外部ライブラリを `/volume1/media/personal/photos` 全体ではなく対象サブディレクトリに絞る
