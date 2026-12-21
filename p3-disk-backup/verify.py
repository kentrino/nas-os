"""Validate all zstd frames against an independent hash of the offline disk."""
import hashlib
import pathlib
import re
import subprocess
import sys

image, expected_size, hash_file = sys.argv[1:]
expected = pathlib.Path(hash_file).read_text().strip()
if not re.fullmatch("[0-9a-f]{64}", expected):
    sys.exit("Missing or invalid source SHA-256")
digest = hashlib.sha256()
size = 0
with subprocess.Popen(["zstd", "-dc", image], stdout=subprocess.PIPE) as proc:
    for block in iter(lambda: proc.stdout.read(4 * 1024 * 1024), b""):
        size += len(block)
        digest.update(block)
if proc.returncode or size != int(expected_size) or digest.hexdigest() != expected:
    sys.exit("Level 2 failed: incomplete stream or NVMe SHA-256 mismatch")
print(f"Level 2 verified: {size} bytes match the offline NVMe.")
