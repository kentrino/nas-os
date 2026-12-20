#!/usr/bin/env bash
set -euo pipefail
umask 077
hostnamectl > hostname.txt
uname -a > kernel.txt
cp /etc/os-release os-release
dpkg-query -W > packages.tsv
systemctl list-unit-files --no-pager > units.txt
systemctl list-timers --all --no-pager > timers.txt
ip -details addr > addresses.txt
ip route show table all > routes.txt
ss -lntu > ports.txt
tar --acls --xattrs --numeric-owner -cpf config.tar -C / etc ugreen/data var/lib/ugb var/spool/cron
