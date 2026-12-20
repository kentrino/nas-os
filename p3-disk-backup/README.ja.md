[English](README.md)

# Phase 3 — UGOS 停止中のディスク取得

[Phase 2 の USB](../p2-rescue-download/README.ja.md) から起動し、[Phase 1 の SSH 接続確認](../p1-rescue-usb/README.ja.md) を済ませる。コンソールで指紋を照合し、ホスト鍵を `mars-rescue` 名で登録しておく。RAID 2 組の情報を取得するには HDD 4 台を接続する。

## NVMe の識別

`../p4-nixos-install/os-device.local` に内蔵 NVMe の `/dev/disk/by-id/nvme-eui.…` を 1 行で保存する。この Mac では設定済み。Git 管理外のため、別の Mac では信頼できる控えから復元する。レスキュー環境で `ls -l /dev/disk/by-id/nvme-eui.*` を確認し、容量・シリアルと照合する。パーティションのリンクは使わない。Phase 4 の Nix コマンドはこのローカルファイルを含めるため、Phase 4 ディレクトリで `path:$PWD` を使う。バックアップには固有 ID が記録される。

## Mac から実行する

SSH、zstd、shasum、`~/.ssh/mars` を用意する。圧縮イメージには秘密情報が含まれるので、暗号化済みの保存先に 125 GiB の空きを確保する。このディレクトリで IP を実際の値に置き換えて実行する。

```sh
./backup-all.sh 192.168.0.191
```

設定済みの Mac では `~/backup-all.sh offline 192.168.0.191` も使える。各スクリプトは SSH 経由で送り、その場で実行する。接続ごとにホスト名、NVMe の容量とシリアルのハッシュ、マウント、swap、依存デバイス、予期しない md デバイスの有無を確認する。RAID の組み立ては不要。

## 取得結果を確認する

表示されたリポジトリ直下の `backup/nvme-<UTC日時>/` を開く。保存先を変える場合は実行前に `BACKUP_ROOT` に絶対パスを指定する。

| ファイル | 確認する内容 |
| --- | --- |
| disks.json | 型番、シリアル、パーティション UUID を Phase 0 の記録と照合する。 |
| raid.txt | mdadm の出力でメンバー 4 台、アレイ UUID 2 組、役割、イベント数を確認する。台数に警告が出ても NVMe 取得は続く。 |
| disk.img.zst | GPT、EFI、overlay を含む NVMe 全体。展開サイズが 128035676160 バイトであることをスクリプトが確認する。 |
| SHA256SUMS | コピー後に保存先で `shasum -a 256 -c SHA256SUMS` を実行する。 |

途中ファイルを復元に使わない。読み取りエラー時は再試行前に ddrescue での保全を検討する。ハッシュとサイズだけでは起動できるか判断できない。元ディスクを上書きする前に予備ディスクで復旧を試し、HDD の実データも別途保全する。

`bash test.sh` で SSH とディスクを模擬したテストを実行できる。

復旧を検証したら [Phase 4 の準備](../p4-nixos-install/README.ja.md) に進む。
