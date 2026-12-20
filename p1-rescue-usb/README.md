# Phase 1 — mars のレスキュー USB

UGOS を停止した状態で内蔵 NVMe の全ディスクイメージを取得し、HDD の RAID メタデータを調べるための NixOS Live USB。事前に [Phase 0](../p0-ugos-backup/README.md) で稼働中の設定を保存する。バックアップや OS のインストールは自動実行しない。

## 鍵の準備

[鍵の管理](../docs/keys.md) に従い、レスキュー用の age 鍵を用意する。ビルド時に SSH 公開鍵を復号するため、USB の起動に age 鍵は不要。

このディレクトリで age と sops を使い、復号した公開鍵の指紋が Mac の鍵と一致することを確認する。

```sh
export SOPS_AGE_KEY_FILE="$PWD/../secrets/rescue.key"
sops decrypt --output-type binary rescue.sops.json | ssh-keygen -lf -
ssh-keygen -lf ~/.ssh/mars.pub
```

SSH 公開鍵を更新する場合は次を実行し、暗号文をコミットして再ビルドする。

```sh
sops encrypt --age "$(age-keygen -y "$SOPS_AGE_KEY_FILE")" --input-type binary --output-type json ~/.ssh/mars.pub > rescue.sops.json.new && mv rescue.sops.json.new rescue.sops.json
```

## ISO を作る

1. GitHub のリモート設定後、対象リポジトリを確認して一度だけ `gh secret set RESCUE_AGE_KEY < ../secrets/rescue.key` を実行する。
2. このディレクトリと [ワークフロー](../.github/workflows/rescue.yml) を反映し、信頼できるブランチで **Actions → Build mars rescue ISO → Run workflow** を実行する。
3. 1 日以内に Artifacts の `mars-rescue` をダウンロードし、このディレクトリに展開して実行する。

```sh
shasum -a 256 -c SHA256SUMS &&
  age -d -i ../secrets/rescue.key -o mars-rescue.iso mars-rescue.iso.age
```

復号が成功したら、Mac で balenaEtcher などを使い ISO を USB に書き込む。書き込み先は消去されるため、容量とデバイス名を照合する。

### ローカルでビルドする場合

信頼できる x86_64 Linux の Nix ビルダーと age、sops、ssh-keygen、shasum を用意し、このディレクトリで `bash build.sh` を実行する。上と同じ手順で復号する。

## USB から起動して SSH 接続する

1. UGOS を正常終了する。HDD の RAID 情報も収集する場合は 4 台を接続しておく。
2. 有線 LAN、モニター、キーボードを接続し、UEFI の起動メニューから USB を選ぶ。長時間のコピー前に watchdog による再起動や冷却の問題がないか確認する。
3. Live 環境のコンソールで次を実行し、DHCP で取得した IP と SSH ホスト鍵の指紋を確認する。

```sh
hostname
ip -br addr
sudo ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

4. ホスト名が `mars-rescue` であることを確認し、Mac で下記の IP を実際の値に置き換えて接続する。初回の指紋はコンソールと照合する。

```sh
ssh -i ~/.ssh/mars -o IdentitiesOnly=yes -o HostKeyAlias=mars-rescue root@192.168.0.191
```

Live 環境の再起動でホスト鍵が変わった場合は、新しい指紋を現地で確認してから `ssh-keygen -R mars-rescue` で専用の登録を更新する。UGOS のホスト鍵はそのまま残せる。

## バックアップ前の確認

SSH 接続先で次を実行する。

```sh
lsblk -o NAME,SIZE,MODEL,SERIAL,TYPE,FSTYPE,MOUNTPOINTS
swapon --show
ls /sys/block/md*
```

- NVMe は約 119 GiB。型番とシリアルで識別し、配下にマウントや有効な swap があればコピーを開始しない。
- RAID1 の自動組み立てを抑止しているため、通常は md デバイスがなく、最後のコマンドは該当なしになる。予期しない md デバイスがあれば状態を調べる。
- HDD は各ディスクの第 2 パーティションが RAID メンバー。デバイス名を確認してから、各メンバーに対して `mdadm --examine /dev/sda2` のように参照する。RAID を組み立てない状態では、その上の LVM は見えない。

この USB に書き込みを物理的に防ぐ機能はない。NVMe のイメージ、RAID 情報、HDD 上の実データはそれぞれ別に保全する。バックアップの保存先は Mac などの別媒体にし、検証が終わるまで内蔵ディスクを初期化しない。

## USB 起動後の NVMe バックアップ


1. UGOS を正常終了し、上記の手順 に従ってホスト鍵と IP を確認する。
2. Mac で `~/backup-all.sh offline 192.168.0.191` を実行する。IP は実際の値に変更する。
3. Mac のリポジトリ直下の `backup/nvme-日時/` に移動し、`shasum -a 256 -c SHA256SUMS` で再確認する。

`dump-ugreen-os-partition.sh` は mars-rescue の NVMe の容量、シリアル、マウント、swap、依存デバイスを確認し、ディスク全体を読み取る。圧縮ストリームを Mac に保存し、展開サイズが 128035676160 バイトと一致した場合だけ `disk.img.zst` に確定する。失敗時の .partial は復元用に使わない。読み取りエラーがある場合は繰り返し実行せず ddrescue での保全を検討する。

Mac からこのディレクトリの `./dump-ugreen-os-partition.sh 192.168.0.191` を直接実行してもよい。イメージには秘密情報が含まれるため、暗号化された保存先を使う。保存先の変更には `BACKUP_ROOT` を指定する。
