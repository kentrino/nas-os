#!/usr/bin/env bash
set -euo pipefail
umask 077
(cd / && runuser -u postgres -- pg_dumpall -w -h /var/run/postgresql -p 5432) > postgres.sql
test -s postgres.sql
