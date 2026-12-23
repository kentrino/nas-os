[English](README.md)

# mars 専用 USB

P0 を済ませてから、この変更を含む [P1](../../../p1-rescue-usb/README.ja.md) を Linux でビルドし、[P2](../download/README.ja.md) で復号する。従来の ISO は使えない。以下はリポジトリ直下の Mac で実行する。

Mac が SSH でチャンクごとの処理を制御するため、取得中は接続を維持する。イメージは NAS 内で直接書き込み、レスキュー側に Node.js は不要。

## 準備

Mac の Nix 環境に nixpkgs の `xorriso` と `e2fsprogs` を追加する。以下で 3 コマンドのパスを確認する。

```sh
pnpm install --frozen-lockfile
/usr/bin/which xorriso mkfs.ext4 debugfs
mars=./install-script/src/mars.ts
"$mars" usb inspect
```

機種・容量を確認し、下の `usb-XXXXXXXX` を表示された `deviceId`（USB シリアル番号に `usb-` を付けたもの）に置き換える。シリアル番号が取得できない場合や重複する場合は停止する。検証・取り出し用の diskN は現在の `id` に置き換える。対象は /Volumes/Pleiades の単独 APFS ボリュームを持つ外付け USB ディスク。準備には 512 バイトの論理セクターと 150 GiB 以上の容量が必要。既定では ISO を一時展開して検査するだけ。

```sh
device=usb-XXXXXXXX
"$mars" usb prepare "$device"
```

**次の --erase は対象ディスクの全パーティションと全データを消去する。** 必要なデータを別媒体に退避してから実行する。端末で確認文を入力し、sudo を許可する。初期化中はディスクを抜き差ししない。

```sh
"$mars" usb prepare "$device" --erase
"$mars" usb verify diskN
diskutil eject diskN
```

GPT の先頭に 8 GiB の FAT32 EFI システムパーティション MARSRESCUE、残りに暗号化なしの ext4 MARSBACKUP を作る。prepare の最後にも verify と同じ照合を行う。Mac が ext4 を認識できない場合は「無視」を選ぶ。作成後に Etcher や prepare で再書き込みするとバックアップが失われる。verify は起動試験を含まない。

フォーマット完了後にマウントやコピーで停止した場合は、必要に応じて安全に取り出して再接続し、同じ USB シリアルで `"$mars" usb prepare "$device" --resume` を実行する。MARSRESCUE のみを sudo でマウントし、既存ファイルを上書きせずに不足分をコピーして照合する。MARSBACKUP は検査のみ。再開時に `--erase` は使わない。

## P3 から P4 へ

HDD 4 台を接続して USB から UEFI 起動し、P1 の手順で SSH ホスト鍵を照合する。IP は実際の値に置き換える。

```sh
ip=192.168.0.191
"$mars" usb capture "$ip"
```

表示される nvme-… 名を控える。起動 USB の第2領域に NAS が直接書き込み、NVMe を再読して Level 2 まで照合する。中断後は同じ名前を第2引数に渡して再開できる。実行中の重複取得は避ける。強制終了でロックが残ったときは [P3](../backup/README.ja.md#disk) を参照する。

Mac に 125 GiB の空きを確保し、SSH 経由で独立したコピーを作る。以下の名前と保存先は実際の値に置き換える。

```sh
"$mars" usb copy "$ip" nvme-YYYYMMDDTHHMMSSZ
"$mars" backup verify PHASE0_DIR PHASE3_DIR
```

PHASE3_DIR は copy が表示した Mac 上のディレクトリ。P0 との照合後に NAS を停止して HDD を取り外し、同じ USB で再起動して [P4](../install/README.ja.md) に進む。P0 と P3 は秘密情報を含むため両方の保管先を管理する。共有データは別途退避する。
