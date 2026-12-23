[English](README.md)

<a id="live"></a>

# Phase 0 — UGOS 稼働中の設定バックアップ

この Mac では `~/backup-all.sh live` も使える。保存先は Mac のリポジトリ直下の `backup/`。外付けディスクを使う場合はマウントを確認し、`BACKUP_ROOT` に保存先の絶対パスを設定する。

## 実行方法

Mac に Node.js 24 と pnpm、SSH、zstd、tar を用意し、`ssh mars` で UGOS に接続できることを確認する。このディレクトリで `../mars.ts backup live` を実行し、mars の sudo パスワードを入力する。設定を変更する前に実行する。

NVMe は `../../../nixos/hosts/mars/os-device.local` の by-id、容量、シリアルで照合する。HDD 4 台を接続した状態で実行する。アーカイブ内の `raid.txt` が Phase 4 の照合元になる。旧形式のアーカイブは取り直す。Mac と NAS のコピーは圧縮のみで、追加の暗号化は行わない。

| 収集項目 | 主な取得内容 |
| --- | --- |
| system | OS、ネットワーク、サービス、パッケージ、/etc、UGREEN 設定、cron |
| storage | NVMe のパーティション表、RAID メタデータ、LVM 構成 |
| shares | ユーザー、グループ、共有直下の ACL、Samba |
| docker | コンテナ構成、イメージ一覧、ネットワーク、ボリューム定義 |
| postgres | ローカル PostgreSQL の論理ダンプ（DB ロール `ugreen`、5432 番） |

OS ユーザー `postgres` で実行し、既存の PostgreSQL パスワードファイルが使える場合はそれを利用する。入力を求められた場合は DB ロール `ugreen` のパスワードを端末で入力する。sudo のパスワードとは用途が異なる。不明な場合は推測せず中断する。

DB パスワードが不明な場合はリポジトリ直下で `pnpm mars backup live --skip-postgres` を実行する。DB と WAL が所定の OS NVMe 上にあり、外部テーブルスペースがないことを確認した場合のみ `postgres SKIPPED_NVME` を記録する。SQL ダンプは含まれない。UGOS を正常にシャットダウンしてから P3 で NVMe 全体を取得・検証する。既存の FAILED は無効。

NAS の `/volume2/mars-backup-日時-識別子/` に設定アーカイブを残し、Mac にコピーして SHA-256 を照合する。各項目の結果はアーカイブの `status.txt` に記録する。FAILED があれば部分バックアップとして扱い、エラーを確認して再取得する。PostgreSQL の認証やアプリの状態によっては取得できない。稼働中のファイルは同一時点のスナップショットではない。

## 保管上の注意

設定アーカイブは圧縮のみで、パスワードハッシュ、秘密鍵、環境変数などを含み得る。検証後は NAS 上のコピーの保管要否を判断する。HDD の共有ファイル、Docker のボリューム内容、アプリデータ全体は別途保全する。

## 次の手順

全項目の成功を確認してから [Phase 1 のレスキュー USB](../../../p1-rescue-usb/README.ja.md) に進む。NVMe の全体イメージは UGOS 停止後に取得する。

<a id="disk"></a>

# Phase 3 — UGOS 停止中のディスク取得

Pleiades を使う場合は [専用 USB の作成と直接バックアップ](../usb/README.ja.md) に従う。Etcher で書き込むと Backup 領域も消える。

[Phase 2 の USB](../download/README.ja.md) から起動し、[Phase 1 の SSH 接続確認](../../../p1-rescue-usb/README.ja.md) を済ませる。コンソールで指紋を照合し、ホスト鍵を `mars-rescue` 名で登録しておく。RAID 2 組の情報を取得するには HDD 4 台を接続する。

## NVMe の識別

`../../../nixos/hosts/mars/os-device.local` に内蔵 NVMe の `/dev/disk/by-id/nvme-eui.…` を 1 行で保存する。この Mac では設定済み。Git 管理外のため、別の Mac では信頼できる控えから復元する。レスキュー環境で `ls -l /dev/disk/by-id/nvme-eui.*` を確認し、容量・シリアルと照合する。パーティションのリンクは使わない。ローカル設定を含めるため、Nix コマンドは `nixos/` で `path:$PWD` を使う。バックアップには固有 ID が記録される。

## Mac から実行する

Node.js 24 と pnpm、SSH、zstd、shasum、`~/.ssh/mars` を用意する。圧縮イメージには秘密情報が含まれるので、Mac の保存先に 125 GiB の空きを確保する。このディレクトリで IP を実際の値に置き換えて実行する。

```sh
../mars.ts backup disk 192.168.0.191
```

設定済みの Mac では `~/backup-all.sh offline 192.168.0.191` も使える。Mac の TypeScript から SSH でコマンドを実行する。レスキュー側に Node.js は不要。OpenSSH の接続はコマンド内で共有し、終了時に閉じる。ディスクを読むたびにホスト名、NVMe の容量とシリアルのハッシュ、マウント、swap、依存デバイス、予期しない md デバイスの有無を確認する。RAID の組み立ては不要。

## 取得結果を確認する

表示されたリポジトリ直下の `backup/nvme-<UTC日時>/` を開く。保存先を変える場合は実行前に `BACKUP_ROOT` に絶対パスを指定する。

| ファイル | 確認する内容 |
| --- | --- |
| disks.json | 型番、シリアル、パーティション UUID を Phase 0 の記録と照合する。 |
| raid.txt | mdadm の出力でメンバー 4 台、アレイ UUID 2 組、役割、イベント数を確認する。台数に警告が出ても NVMe 取得は続く。 |
| disk.img.zst | GPT、EFI、overlay を含む NVMe 全体。展開サイズが 128035676160 バイトであることをスクリプトが確認する。 |
| SHA256SUMS | コピー後に保存先で `shasum -a 256 -c SHA256SUMS` を実行する。 |

## 切断時の再開と検証

転送は 1 GiB 単位。切断後は同じ USB 環境で、表示された未完了ディレクトリを第 2 引数に渡す。IP と日時を実際の値に置き換える。

```sh
../mars.ts backup disk 192.168.0.191 ../../../backup/nvme-YYYYMMDDTHHMMSSZ
```

完了済みフレームを保持し、途中のフレームから再開する。強制終了で `.capturing` が残った場合だけ、他の処理が動いていないことを確認してからその空ディレクトリを取り除く。読み取りエラーなら反復せず ddrescue を検討する。

- Level 1 では圧縮ストリーム、展開サイズと保存ファイルの SHA-256 を検査する。
- Level 2 では NAS で NVMe をもう一度全読みし、`source.sha256` を Mac で展開した内容の SHA-256 と照合する。不一致のときは原因を調べ、新規取得する。

バックアップは追加暗号化なし。途中ファイルは復元に使わない。Level 2 は取得時点のバイト一致までで、起動可能性は未検証。共有データは別途保全する。[Phase 4](../install/README.ja.md) では Phase 0 と Phase 3 の両ディレクトリを使う。

`../mars.ts test` で転送と切断を模擬できる。
