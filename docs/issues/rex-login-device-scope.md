# Rex のログインが SSH の端末制限を迂回する

**未着手（2026-12-24 時点）** / 優先度: 高

SSH は管理 Mac（`antares`）の Tailscale IP と公開鍵に限定している。一方 Rex login server は、tailnet 上で `kentrino@github` としてログインしている端末であれば、追加の認証なしに `kentrino` のシェルを渡す。SSH に課した端末制限が、同じアカウントのシェルに対しては効いていない。

## 現状

- [nixos/modules/services/rex.nix](../../nixos/modules/services/rex.nix) は `tailscale:kentrino@github` を `kentrino` アカウントに対応づけている。端末は区別しない。
- [nixos/modules/networking/default.nix](../../nixos/modules/networking/default.nix) は `7297` を `tailscale0` 全体に開けている。`22` は `antares` の IP に限定している。
- 実機では Tailscale Serve が tailnet 限定で待ち受けている。

  ```console
  # tailscale serve status
  https://mars.tailc3d865.ts.net:7297 (tailnet only)
  |-- / proxy unix:/run/rex/serve.sock
  ```

- `tailscale status` では、`mars` 以外に `kentrino@` の端末が 8 台ある（macOS 7 台、iOS 1 台）。いずれも `7297` に到達できる。
- `kentrino` は `/volume1` と `/volume2` の全データを読み書きできる。`sudo` にはパスワードが必要なので、root には直接上がれない。
- Tailscale のログインは GitHub SSO である。GitHub アカウントを奪われると、端末を tailnet に追加して同じ経路を使える。
- ソケット（`/run/rex/serve.sock`）は root の `0600` で、ローカルの他ユーザーが身元を偽装する経路は確認されなかった。ユーザー単位の認証を維持する判断は [Rex のドメインの決定](../decisions/rex-domain.ja.md) に記録がある。

## 解決と判断できる状態

- `kentrino` のシェルを得られる端末が明示的に決まっており、それ以外の端末は tailnet にいても `7297` でシェルを得られない。
- 新しい端末が tailnet に加わっただけでは、`mars` のシェルに到達できない。

## 未決事項

- Rex をどの端末から使う想定か。`antares` だけか、iPhone などからも使うか。
- 制限をどこで行うか。候補は Tailscale Grants、ファイアウォールでの送信元 IP 制限（`22` と同じ方式）、Device Approval や Tailnet Lock。Grants と Device Approval は [tailscale-and-ssh-hardening.md](tailscale-and-ssh-hardening.md) の対応項目と重なる。
- Tailscale Serve 経由の接続に、ファイアウォールの送信元 IP 制限が効くか。実機では `tailscaled` が `tailscale0` のアドレスで `7297` を待ち受けているが、制限の効果は未確認。

## 関連ファイル

- [nixos/modules/services/rex.nix](../../nixos/modules/services/rex.nix) — アカウントと principal の対応
- [nixos/modules/networking/default.nix](../../nixos/modules/networking/default.nix) — `7297` の開放
- [.github/ci/security.nix](../../.github/ci/security.nix) — 許可ルールの期待値
- [docs/decisions/rex-domain.ja.md](../decisions/rex-domain.ja.md) — Tailscale Serve を使う決定
