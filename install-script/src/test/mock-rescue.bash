readlink() { echo /dev/nvme7n1; }
hostname() { echo mars-rescue; }
blockdev() { echo 7; }
sha256sum() { cat >/dev/null; echo df96341f5a5b88015d700623c3d0b6f043649aa8a579b54fc3c0a09f942f957a; }
uname() { echo x86_64; }
findmnt() { echo /dev/sda1; }
swapon() { if [[ $FAULT == swap ]]; then echo /dev/nvme7n1p5; fi; }
ls() { :; }
compgen() { return 1; }
lsblk() {
  case $1 in
    -bdno) echo serial ;;
    -nrpo) if [[ $FAULT == mount ]]; then echo /overlay; fi ;;
    -o) echo 'mock inventory' ;;
    -srnpo) printf '/dev/sda1 part\n/dev/sda disk\n' ;;
    -dnro) echo usb ;;
    -dnpo)
      printf '/dev/nvme7n1 disk\n/dev/sda disk\n'
      if [[ $FAULT == hdd ]]; then echo '/dev/sdb disk'; fi ;;
    *) exit 1 ;;
  esac
}
