#!/usr/bin/env bash
sha256sum < "${dev:?missing preflight}" | cut -d' ' -f1
