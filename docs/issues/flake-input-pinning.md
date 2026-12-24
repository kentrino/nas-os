# flake 入力の追従先が固定されておらず、週次更新で無審査のコードが入る

> 以下は調査時点の記録。現在の更新手順は [Renovate](../renovate.md) を参照。

**未着手（2026-12-24 時点）** / 優先度: 中

`mars` で動くコードは `nixos/flake.lock` のハッシュで固定されている。一方、[nixos/flake.nix](../../nixos/flake.nix) の入力は可変な参照を追従しており、週次の `nix flake update` がその時点の最新をまとめて取り込む。上流のいずれかが侵害されると、次の更新 PR にそのコードが入る。

## 現状

| 入力 | 追従先 | `mars` での役割 |
| --- | --- | --- |
| `rex` | `https://pkgs.superlogical.com/rex/nix/stable.tar.gz`（可変 URL） | root で動く login server と NixOS モジュール |
| `sops-nix` | `github:Mic92/sops-nix`（既定ブランチの先頭） | 起動時に root で全シークレットを復号 |
| `disko` | `github:nix-community/disko`（既定ブランチの先頭） | ディスク構成の NixOS モジュール |
| `nixpkgs` | `github:NixOS/nixpkgs/nixos-26.11`（リリースブランチ） | システム全体 |
| `nixos-anywhere` | `github:nix-community/nixos-anywhere`（既定ブランチの先頭） | Mac 側のインストーラーのみ |

- `rex` はビルド済みバイナリを配布元から取得する。flake の tarball とバイナリのハッシュ（`sources.json`）はどちらも同じ配布元が発行しており、第三者の署名や検証はない。現在のロックは `stable/1.0.1.tar.gz` を指している。
- バイナリキャッシュは既定の `cache.nixos.org` のみで、追加の substituter は設定していない。
- 更新 PR をマージした後の扱いは [auto-update-sensitive-paths.md](auto-update-sensitive-paths.md) を参照。

## 解決と判断できる状態

- 各入力について、どの参照を追従するか、更新を誰がいつ判断するかが決まっている。
- root で動く第三者コード（`rex`、`sops-nix`）のバージョンが、運用者の意図しないタイミングで上がらない。

## 未決事項

- `rex` をバージョン固定 URL（`stable/<version>.tar.gz`）にして、週次更新の対象から外すか。
- `sops-nix` と `disko` をタグまたはコミットに固定するか。固定すると更新は手動で参照を書き換える運用になる。
- 更新 PR を作成から一定日数おいてからマージする運用にするか。
- Immich の機械学習モデルや Jellyfin のプラグインなど、実行時に取得されるものを対象に含めるか。現状どれが実際に取得されているかは未確認。

## 関連ファイル

- [nixos/flake.nix](../../nixos/flake.nix) — 入力の定義
- [nixos/flake.lock](../../nixos/flake.lock) — 現在のロック
- [nixos/modules/services/rex.nix](../../nixos/modules/services/rex.nix) — Rex login server の有効化
- [.github/workflows/update-flake.yml](https://github.com/kentrino/ugreen-nas-nixos/blob/76c3122e3ab5c6cd42037c1514685724c63c0e87/.github/workflows/update-flake.yml) — 週次の更新
