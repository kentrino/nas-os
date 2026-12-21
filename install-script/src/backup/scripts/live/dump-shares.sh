#!/usr/bin/env bash
set -euo pipefail
umask 077
getent passwd > users.txt
getent group > groups.txt
find /volume1 /volume2 -mindepth 1 -maxdepth 1 -type d -exec getfacl -p {} + > share-acls.txt
tar --acls --xattrs --numeric-owner -cpf samba.tar -C / var/lib/samba
