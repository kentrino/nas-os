#!/usr/bin/env python3
"""Generate (or reuse) mars media & SMB credentials in Bitwarden and encrypt them with SOPS.

Usage:
  export BW_SESSION="$(bw unlock --raw)"
  python3 scripts/sync-media-secrets.py
"""

from __future__ import annotations

import base64
import json
import os
import pathlib
import secrets
import string
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOPS_KEY = ROOT / "secrets" / "sops.key"
SMB_FAMILY_SOPS = ROOT / "nixos" / "hosts" / "mars" / "smb-family.sops.json"
MEDIA_PROVISION_SOPS = ROOT / "nixos" / "hosts" / "mars" / "media-provision.sops.json"

ACCOUNTS = [
    ("jellyfin", "admin", "mars Jellyfin (kentrino)", "kentrino", "https://jelly.mars.hane.dad"),
    ("jellyfin", "family", "mars Jellyfin (family)", "family", "https://jelly.mars.hane.dad"),
    ("immich", "admin", "mars Immich (kentrino)", "kentrino@mars.hane.dad", "https://photos.mars.hane.dad"),
    ("immich", "family", "mars Immich (family)", "family@mars.hane.dad", "https://photos.mars.hane.dad"),
    ("komga", "admin", "mars Komga (kentrino)", "kentrino@mars.hane.dad", "https://comics.mars.hane.dad"),
    ("komga", "family", "mars Komga (family)", "family@mars.hane.dad", "https://comics.mars.hane.dad"),
]


def run(cmd: list[str], *, input_bytes: bytes | None = None, env: dict[str, str] | None = None) -> bytes:
    res = subprocess.run(cmd, input=input_bytes, capture_output=True, env=env)
    if res.returncode != 0:
        err = res.stderr.decode(errors="replace").strip()
        raise RuntimeError(f"Command failed ({cmd[0]}): {err}")
    return res.stdout


def gen_password(length: int = 24) -> str:
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(length))


def bw_json(args: list[str], *, input_text: str | None = None) -> object:
    out = run(["bw", *args], input_bytes=input_text.encode() if input_text is not None else None)
    text = out.decode().strip()
    return json.loads(text) if text else None


def ensure_bw_unlocked() -> None:
    if not os.environ.get("BW_SESSION"):
        raise SystemExit('BW_SESSION is not set. Run: export BW_SESSION="$(bw unlock --raw)"')
    status = bw_json(["status"])
    if not isinstance(status, dict) or status.get("status") != "unlocked":
        raise SystemExit(f"Bitwarden vault is not unlocked (status={status}).")
    run(["bw", "sync"])


def ensure_bw_login(name: str, username: str, uri: str, password: str | None = None) -> str:
    items = bw_json(["list", "items", "--search", name])
    if isinstance(items, list):
        for item in items:
            if item.get("type") == 1 and item.get("name") == name:
                existing = (item.get("login") or {}).get("password")
                if existing:
                    print(f"Reusing existing Bitwarden item: {name}")
                    return existing

    pw = password or gen_password()
    payload = {
        "type": 1,
        "name": name,
        "notes": "Managed by ugreen/scripts/sync-media-secrets.py",
        "login": {
            "username": username,
            "password": pw,
            "uris": [{"match": None, "uri": uri}],
        },
    }
    encoded = base64.b64encode(json.dumps(payload).encode()).decode()
    run(["bw", "create", "item", encoded])
    print(f"Created Bitwarden item: {name}")
    return pw


def main() -> None:
    ensure_bw_unlocked()
    pub = run(["age-keygen", "-y", str(SOPS_KEY)]).decode().strip()

    # Also store existing mars-smb-family password in Bitwarden if present
    if SMB_FAMILY_SOPS.exists():
        env = {**os.environ, "SOPS_AGE_KEY_FILE": str(SOPS_KEY)}
        smb_pw = run(
            ["nix", "run", "nixpkgs#sops", "--", "--decrypt", "--input-type", "json", "--output-type", "binary", str(SMB_FAMILY_SOPS)],
            env=env,
        ).decode().strip()
        ensure_bw_login("mars SMB (family)", "family", "smb://mars.tailc3d865.ts.net/family", password=smb_pw)

    secret_data: dict[str, dict[str, dict[str, str]]] = {}
    for service, role, item_name, username, uri in ACCOUNTS:
        pw = ensure_bw_login(item_name, username, uri)
        secret_data.setdefault(service, {})[role] = {
            "username": username,
            "password": pw,
        }

    enc = run(
        [
            "nix", "run", "nixpkgs#sops", "--",
            "--encrypt", "--age", pub,
            "--input-type", "binary", "--output-type", "json", "/dev/stdin",
        ],
        input_bytes=(json.dumps(secret_data) + "\n").encode(),
    )
    MEDIA_PROVISION_SOPS.write_bytes(enc)
    MEDIA_PROVISION_SOPS.chmod(0o600)
    run(["bw", "sync"])
    print(f"Encrypted {MEDIA_PROVISION_SOPS.relative_to(ROOT)} and synced Bitwarden.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
