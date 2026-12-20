#!/usr/bin/env bash
# preflight sets dev. Keep stdout binary only.
dd if="${dev:?missing preflight}" bs=4M iflag=fullblock status=progress | zstd -T2 -3 -c
