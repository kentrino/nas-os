import { ensure } from "../io";
import { command, type Remote } from "../remote";

export const serialHash = "df96341f5a5b88015d700623c3d0b6f043649aa8a579b54fc3c0a09f942f957a";

// Run the guard in the same shell as each read, even after an SSH reconnect.
export function guard(device: string, size: number) {
  ensure(/^\/dev\/disk\/by-id\/nvme-eui\.[a-f0-9]{16}$/.test(device), "Invalid NVMe ID");
  return command`dev=${device}
[[ $(hostname) == mars-rescue ]] || { echo "Unexpected rescue hostname" >&2; exit 1; }
resolved=$(readlink -e "$dev")
[[ $resolved =~ ^/dev/nvme[0-9]+n[0-9]+$ ]] || { echo "Invalid NVMe path" >&2; exit 1; }
[[ $(blockdev --getsize64 "$dev") == ${size} ]] || { echo "Unexpected disk size" >&2; exit 1; }
serial=$(lsblk -bdno SERIAL "$dev" | sha256sum | cut -d' ' -f1)
[[ $serial == ${serialHash} ]] || { echo "Unexpected disk serial" >&2; exit 1; }
mounts=$(lsblk -nrpo MOUNTPOINTS "$dev")
[[ ! $mounts =~ [^[:space:]] ]] || { echo "Mounted NVMe" >&2; exit 1; }
swap=$(swapon --noheadings --show=NAME)
while read -r active; do
  [[ $active != "$resolved" && $active != "$resolved"p* ]] || { echo "Active NVMe swap" >&2; exit 1; }
done <<< "$swap"
name=$(basename "$resolved")
shopt -s nullglob
for node in "/sys/class/block/$name" "/sys/class/block/$name"p*; do
  holders=$(ls -A "$node/holders")
  [[ -z $holders ]] || { echo "Active holder on $node" >&2; exit 1; }
done
for md in /sys/block/md*; do echo "Unexpected md device $md" >&2; exit 1; done
shopt -u nullglob
`;
}

export async function checkTarget($: Remote, device: string, size: number) {
  const resolved = await $.run(guard(device, size) + 'echo "$resolved"');
  ensure(
    (await $`uname -m && test -d /sys/firmware/efi/efivars`) === "x86_64",
    "Boot rescue USB in x86_64 UEFI mode",
  );
  await $.print`lsblk -o NAME,TYPE,TRAN,SIZE,MODEL,MOUNTPOINTS`;
  const media = await $`findmnt -nro SOURCE /iso`;
  const disks = (await $`lsblk -srnpo NAME,TYPE ${media}`)
    .split("\n")
    .map((row) => row.split(/\s+/))
    .filter(([, kind]) => kind === "disk");
  ensure(disks.length === 1, "Ambiguous rescue disk");
  const usb = disks[0][0];
  ensure(usb !== resolved && (await $`lsblk -dnro TRAN ${usb}`) === "usb", "Invalid rescue USB");
  for (const row of (await $`lsblk -dnpo NAME,TYPE`).split("\n")) {
    const [disk, kind] = row.split(/\s+/);
    ensure(kind !== "disk" || disk === resolved || disk === usb, "Unexpected disk " + disk);
  }
  console.log("Rescue USB and NVMe checks passed. No installation performed.");
}
