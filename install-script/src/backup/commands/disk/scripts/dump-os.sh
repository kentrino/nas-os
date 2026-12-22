#!/usr/bin/env bash
# GNU dd on the rescue host. Each transfer is an independent zstd frame.
dd if="${dev:?missing preflight}" bs=4M iflag=fullblock,skip_bytes,count_bytes \
  skip="$3" count="$4" status=none | zstd -T2 -3 -c
