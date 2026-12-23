#!/usr/bin/env bash
set -euo pipefail
umask 077
# UGOS only accepts the ugreen database role on its local socket.
# Let libpq use the OS account's password file or prompt on the SSH terminal.
echo 'PostgreSQL: DB role ugreen. If prompted, enter the database password (not sudo).' >&2
if (cd / && runuser -u postgres -- pg_dumpall -U ugreen -h /var/run/postgresql -p 5432) > postgres.sql.partial &&
  test -s postgres.sql.partial; then
  mv postgres.sql.partial postgres.sql
else
  rm -f -- postgres.sql.partial
  exit 1
fi
