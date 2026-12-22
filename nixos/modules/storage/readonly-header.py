"""Prepare a RAM-only ext4 header for read-only inspection of UGOS volumes."""
import struct
import sys


def checksum(data):
    crc = 0xffffffff
    for byte in data:
        crc ^= byte
        for _ in range(8):
            crc = (crc >> 1) ^ (0x82f63b78 if crc & 1 else 0)
    return crc


with open(sys.argv[1], "rb") as source:
    header = bytearray(source.read(4096))
sb = memoryview(header)[1024:2048]
if (len(header) != 4096 or sb[56:60] != b"\x53\xef\x01\x00"
        or struct.unpack_from("<I", sb, 24)[0] != 2
        or struct.unpack_from("<III", sb, 92) != (0x103c, 0x200022c2, 0x256b)
        or checksum(sb[:1020]) != struct.unpack_from("<I", sb, 1020)[0]):
    sys.exit("Unexpected UGOS ext4 header, state or checksum")
# Mask the vendor incompat flag only in this copy. Never modify the source LV.
struct.pack_into("<I", sb, 96, 0x22c2)
struct.pack_into("<I", sb, 1020, checksum(sb[:1020]))
with open(sys.argv[2], "xb") as output:
    output.write(header)
