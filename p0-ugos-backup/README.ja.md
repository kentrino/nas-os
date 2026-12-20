[English](README.md)

# Phase 0 — UGOS 稼働中の設定バックアップ

Mac の `~/backup-all.sh` と `~/backups-scripts` はこのディレクトリの同名ファイル、ディレクトリへのリンク。このディレクトリからは `./backup-all.sh` でも実行できる。保存先は Mac のリポジトリ直下の `backup/`。外付けディスクを使う場合はマウントを確認し、`BACKUP_ROOT` に保存先の絶対パスを設定する。

## 実行方法

Mac に SSH、openssl、zstd、shasum、tar を用意し、`ssh mars` で UGOS に接続できることを確認する。このディレクトリで `./backup-all.sh live` を実行し、mars の sudo パスワードを入力する。設定を変更する前に実行する。

| スクリプト | 主な取得内容 |
| --- | --- |
| dump-system.sh | OS、ネットワーク、サービス、パッケージ、/etc、UGREEN 設定、cron |
| dump-storage.sh | NVMe のパーティション表、RAID メタデータ、LVM 構成 |
| dump-shares.sh | ユーザー、グループ、共有直下の ACL、Samba |
| dump-docker.sh | コンテナ構成、イメージ一覧、ネットワーク、ボリューム定義 |
| dump-postgres.sh | ローカル PostgreSQL の論理ダンプ（postgres ユーザー、5432 番） |

NAS の `/volume2/mars-backup-日時-識別子/` に設定アーカイブを残し、Mac にコピーして SHA-256 を照合する。各項目の結果はアーカイブの `status.txt` に記録する。FAILED があれば部分バックアップとして扱い、エラーを確認して再取得する。PostgreSQL の認証やアプリの状態によっては取得できない。稼働中のファイルは同一時点のスナップショットではない。

## 保管上の注意

設定アーカイブは圧縮のみで、パスワードハッシュ、秘密鍵、環境変数などを含み得る。暗号化済みの保存先を使い、検証後は NAS 上のコピーの保管要否を判断する。HDD の共有ファイル、Docker のボリューム内容、アプリデータ全体は別途保全する。

## 次の手順

全項目の成功を確認してから [Phase 1 のレスキュー USB](../p1-rescue-usb/README.ja.md) に進む。NVMe の全体イメージは UGOS 停止後に取得する。
