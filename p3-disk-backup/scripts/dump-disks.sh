#!/usr/bin/env bash
lsblk --json --bytes -o NAME,PATH,SIZE,MODEL,SERIAL,TYPE,FSTYPE,UUID,PARTUUID,MOUNTPOINTS |
  jq --arg id "${dev:?missing preflight}" --arg path "${resolved:?missing preflight}" \
    '. + {osDevice: $id, osPath: $path}'
