# レスキュー ISO のビルドがタグ指定のアクションに依存している

> 以下は調査時点の記録。現在の更新手順は [Renovate](../renovate.md) を参照。

**未着手（2026-12-24 時点）** / 優先度: 中

レスキュー ISO をビルドするワークフローだけ、アクションをタグで参照している。このジョブは `RESCUE_AGE_KEY` を扱い、成果物の ISO は NAS の全ディスクに触れられる状態で起動される。ISO の完全性は、このジョブで動くすべてのアクションの完全性に依存している。

## 現状

- [.github/workflows/rescue.yml](../../.github/workflows/rescue.yml) はタグ指定である。

  ```text
  actions/checkout@v5
  pnpm/action-setup@v4
  actions/setup-node@v5
  cachix/install-nix-action@v31
  actions/upload-artifact@v4
  ```

- [ci.yml](../../.github/workflows/ci.yml) と [update-flake.yml](https://github.com/kentrino/ugreen-nas-nixos/blob/76c3122e3ab5c6cd42037c1514685724c63c0e87/.github/workflows/update-flake.yml) はコミット SHA で固定している。
- `cachix/install-nix-action` が導入した `nix` を、後続のステップが `RESCUE_AGE_KEY` を環境変数に持った状態で実行する。
- ISO は `RESCUE_AGE_KEY` から導出した公開鍵で暗号化する（[鍵の運用](../keys.md)）。age の暗号化は作成者を証明しないので、復号できることは ISO が正規のビルド結果であることを示さない。`SHA256SUMS` も同じジョブが生成する。
- リポジトリ設定では SHA 固定を強制していない。

  ```console
  $ gh api repos/kentrino/ugreen-nas-nixos/actions/permissions
  {"enabled":true,"allowed_actions":"all","sha_pinning_required":false}
  ```

- Dependabot がこれらのアクションを更新する PR を 5 件開いている（#2〜#6）。

## 解決と判断できる状態

- `rescue.yml` で動くアクションが、タグの付け替えによって変わらない。
- ダウンロードした ISO が意図したコミットからビルドされたものだと、運用者が確認できる。

## 未決事項

- リポジトリ設定で SHA 固定を必須にするか。
- ISO の真正性をどう確認するか。候補は成果物への署名、ローカルビルドとのハッシュ照合、Actions の attestation。
- レスキュー ISO を Actions でビルドし続けるか、信頼できる Mac でのローカルビルドに限るか。

## 関連ファイル

- [.github/workflows/rescue.yml](../../.github/workflows/rescue.yml) — ISO のビルドと暗号化
- [.github/dependabot.yml](https://github.com/kentrino/ugreen-nas-nixos/blob/76c3122e3ab5c6cd42037c1514685724c63c0e87/.github/dependabot.yml) — アクションの更新設定
- [migrate/src/build/build.ts](../../migrate/src/build/build.ts) — ビルドスクリプト
- [docs/keys.md](../keys.md) — `RESCUE_AGE_KEY` の扱い
