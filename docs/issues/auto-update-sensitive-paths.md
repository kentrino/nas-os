# 自動更新の機微パス判定が変更の影響範囲を閉じ込めていない

> 以下は調査時点の記録。現在の更新手順は [Renovate](../renovate.md) を参照。

**未着手（2026-12-24 時点）** / 優先度: 高

`mars-auto-update` は、機微なパスに触れたコミットを手動適用に回す。しかし判定はファイル名で行っており、対象外のファイルからも SSH・ファイアウォール・root 権限のサービスを変更できる。信頼済み署名のコミットであれば、手動確認なしに root でビルド・登録される。

## 現状

- [nixos/modules/services/auto-update.nix](../../nixos/modules/services/auto-update.nix) の機微パスは次のとおり。
  - `nixos/modules/networking/*`、`nixos/modules/storage/*`
  - `nixos/modules/services/access.nix`、`auto-update.nix`、`trusted-update-keys.asc`
  - `nixos/hosts/mars/default.nix`、`disk.nix`、`storage.local.json`、`*.sops.json`
  - `nixos/flake.nix`
- 次のファイルは対象外で、変更すると自動で `nixos-rebuild boot` まで進む。
  - `nixos/flake.lock`
  - `nixos/modules/services/rex.nix`、`media.nix`、`media-provision.nix`、`samba.nix`
- NixOS のモジュールは、どのファイルからでも任意のオプションを設定できる。対象外のファイルに `services.openssh`、`networking.firewall`、`systemd.services` の定義を書けば、機微パスに触れずに同じ効果を得られる。
- 信頼する署名鍵には GitHub の web-flow 鍵が含まれる（[automated-updates.md](automated-updates.md) で許容済み）。Web UI や API 経由のマージは GitHub がこの鍵で署名するので、署名が示すのはリポジトリへの書き込み権限である。
- `main` にはブランチ保護もルールセットもない（[github-security.md](github-security.md)）。

  ```console
  $ gh api repos/kentrino/ugreen-nas-nixos/branches/main/protection
  {"message":"Branch not protected", ...}
  $ gh api repos/kentrino/ugreen-nas-nixos/rulesets
  []
  ```

- 週次の `flake.lock` 更新 PR（[.github/workflows/update-flake.yml](https://github.com/kentrino/ugreen-nas-nixos/blob/76c3122e3ab5c6cd42037c1514685724c63c0e87/.github/workflows/update-flake.yml)）は差分がハッシュだけで、中身を人が審査できない。CI はビルドの成否と [.github/ci/security.nix](../../.github/ci/security.nix) の設定値だけを確認する。
- [.github/ci/security.nix](../../.github/ci/security.nix) の検査は CI 上でのみ走り、`mars` 側では適用前に評価しない。フォールバックのタイマー（04:30）は CI の結果と無関係に `main` を取得する。

以上から、GitHub アカウントまたは書き込み権限を持つトークンを得た者は、対象外のファイルを変更したコミットを `main` に置くだけで、`mars` 上で root の構成を差し替えられる。

## 解決と判断できる状態

- 機微パス以外の変更から、SSH・ファイアウォール・ユーザー・root 権限のサービスを変更するコミットが、手動確認なしに適用されない。
- `flake.lock` の更新が、運用者の確認を経ずに `mars` へ登録されない。あるいは、確認なしで登録してよい範囲が文書で定義されている。

## 未決事項

- 判定を許可リスト方式（自動適用してよいファイルだけを列挙）にするか、評価後の構成を比較する方式にするか。
- `mars` 側で適用前に `security.nix` 相当の検査を走らせるか。
- `flake.lock` を機微パスに入れるか。入れると週次更新はすべて手動適用になる。
- web-flow 鍵を信頼リストに残すか。外す場合、マージは手元で署名する運用になる。
- 「再起動するまで有効にならない」ことを防壁として数えてよいか。`nixos-rebuild boot` が新しい構成のブートローダー導入処理をその場で root 実行するかどうかは、実機で未確認。

## 関連ファイル

- [nixos/modules/services/auto-update.nix](../../nixos/modules/services/auto-update.nix) — 署名検証と機微パス判定
- [nixos/modules/services/trusted-update-keys.asc](../../nixos/modules/services/trusted-update-keys.asc) — 信頼する署名鍵
- [.github/ci/security.nix](../../.github/ci/security.nix) — CI 上のセキュリティ回帰テスト
- [.github/workflows/update-flake.yml](https://github.com/kentrino/ugreen-nas-nixos/blob/76c3122e3ab5c6cd42037c1514685724c63c0e87/.github/workflows/update-flake.yml) — 週次の `flake.lock` 更新 PR
- [flake-input-pinning.md](flake-input-pinning.md) — 更新 PR が取り込む入力の追従先
