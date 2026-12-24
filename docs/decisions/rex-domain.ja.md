[English](rex-domain.md)

# Rex の公開ドメインは Tailscale Serve の `*.ts.net` を使う

## 決定

`mars` 上の Rex login server は `rex.mars.hane.dad` のような独自ドメインではなく、Tailscale Serve の `*.ts.net`（`https://mars.tailc3d865.ts.net:7297`）のまま公開する。

## 理由

- Tailscale Serve の TLS 証明書は `*.ts.net` 専用であり、独自ドメインはそのまま使えない。
- `rex-login-server` は `tailnet-serve:///run/rex/serve.sock` で待ち受け、`tailscaled` が渡す Tailscale ユーザー情報（`tailscale:kentrino@github`）をソケット接続元の UID（`root`）ごと検証して認証している。
- Caddy（`*.mars.hane.dad`）を前に挟むとこのユーザー認証を引き継げず、`127.0.0.1` 向けの無認証リスナー（`allowAnonymous = true`）が必要になり、tailnet 内でのユーザー単位の認可が弱くなる。

## 影響

- Caddy 側の IP 制限などを別途管理せず、`tailscale:kentrino@github` によるユーザー単位の認証を維持できる。
- `rex` CLI はポート `443` と `7297` を自動で試すため、`mars.tailc3d865.ts.net`（または `rex hosts` の短い別名）だけで接続できる。
