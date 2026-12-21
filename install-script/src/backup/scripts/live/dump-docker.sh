#!/usr/bin/env bash
set -euo pipefail
umask 077
docker ps -a --no-trunc > containers.txt
docker image ls --digests > images.txt
docker compose ls -a --format json > compose.json
docker ps -aq | xargs -r docker inspect > containers.json
docker network ls -q | xargs -r docker network inspect > networks.json
docker volume ls -q | xargs -r docker volume inspect > volumes.json
