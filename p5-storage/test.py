#!/usr/bin/env python3
"""Evaluate all stages in a disposable flake. Never activate services."""
import json
import os
import re
from pathlib import Path
import shutil
import subprocess
import tempfile

from prepare import ROOT, generate


def fixture():
    disks = []
    raid = ""
    for i in range(4):
        n = i // 2 + 1
        lv = dict(name=f"ug_test_pool{n}-volume{n}", type="lvm", fstype="ext4",
                  mountpoints=[f"/volume{n}"], uuid=f"aaaaaaaa-1111-2222-3333-{n:012d}")
        part = dict(path=f"/dev/sd{i}2", fstype="linux_raid_member", size=100*n,
                    partuuid=f"bbbbbbbb-1111-2222-3333-{i:012d}",
                    children=[dict(type="raid1", children=[lv])])
        disks.append(dict(children=[part]))
        raid += f"""
--- /dev/sd{i}2 ---
Partition Bytes : {100*n}
    Array UUID : 11111111:22222222:33333333:4444444{n}
    Device UUID : aaaaaaaa:bbbbbbbb:cccccccc:ddddddd{i}
    Device Role : Active device {i%2}
"""
    data = dict(blockdevices=disks)
    return generate(data, data, raid)


def evaluate(directory, expect_failure=False):
    output = subprocess.run([
        "nix", "eval", "--no-update-lock-file", "--json",
        f"path:{directory}#nixosConfigurations.mars.config", "--apply", """
          c: {
            drv = c.system.build.toplevel.drvPath;
            lvm = c.services.lvm.enable;
            initrdLvm = c.boot.initrd.services.lvm.enable;
            swraid = c.boot.swraid.enable;
            disks = builtins.attrNames c.disko.devices.disk;
            mounts = map (m: m.options) (builtins.filter
              (m: builtins.elem m.where [ "/volume1" "/volume2" ]) c.systemd.mounts);
            service = c.systemd.services.mars-storage.serviceConfig.ExecStart or "";
            lvmConf = c.environment.etc."lvm/lvm.conf".text;
          }
        """], capture_output=True, text=True)
    if expect_failure:
        assert output.returncode and "two distinct verified RAID1" in output.stderr, output.stderr
        return
    assert output.returncode == 0, output.stderr
    cfg = json.loads(output.stdout)
    assert not cfg["swraid"] and not cfg["initrdLvm"] and cfg["disks"] == ["os"]
    return cfg


with tempfile.TemporaryDirectory() as tmp:
    flake = Path(tmp) / "nixos"
    shutil.copytree(ROOT / "nixos", flake, ignore=shutil.ignore_patterns("storage.local.json", "result*"))
    host = flake / "hosts/mars"
    path = host / "default.nix"
    text = re.sub(r"(mars\.storage = \{\s+enable = )(true|false);", r"\g<1>false;", path.read_text())
    text = text.replace("    readOnly = false;", "    readOnly = true;")
    path.write_text(text)
    disabled = evaluate(flake)
    assert not disabled["lvm"] and not disabled["mounts"] and not disabled["service"]
    print("Disabled OK", flush=True)
    text = text.replace("    enable = false;", "    enable = true;", 1)
    path.write_text(text)
    evaluate(flake, expect_failure=True)
    volumes = fixture()
    (host / "storage.local.json").write_text(json.dumps(volumes))
    ro = evaluate(flake)
    assert ro["mounts"] == ["nofail,ro,noload"] * 2 and ro["service"].endswith(" ro")
    assert ro["lvm"] and "read_only_volume_list" in ro["lvmConf"]
    print("Read-only OK", flush=True)
    path.write_text(text.replace("    readOnly = true;", "    readOnly = false;"))
    rw = evaluate(flake)
    assert rw["mounts"] == ["nofail,rw"] * 2 and rw["service"].endswith(" rw")
    assert rw["lvm"] and "read_only_volume_list" not in rw["lvmConf"]
    print("Read-write OK", flush=True)
    script = flake / "modules/storage/activate.sh"
    mock = Path(tmp) / "activate.sh"
    mock.write_text(script.read_text().replace("-b $dev", "-n $dev"))
    for mode, mismatch in [("ro", False), ("rw", True), ("rw", False)]:
        log = Path(tmp) / f"{mode}-{mismatch}.log"
        log.touch()
        env = dict(os.environ, LOG=str(log), ACTIVATION=str(mock), MISMATCH="1" if mismatch else "")
        run = subprocess.run(["bash", ROOT / "p5-storage/mock-activation.sh",
                              host / "storage.local.json", mode], env=env)
        assert (run.returncode != 0) == mismatch
        commands = log.read_text().splitlines()
        assert commands.count("assemble") == 2
        assert commands.count("lock") == (4 if mode == "ro" else 0)
        assert commands.count("promote") == (2 if mode == "rw" and not mismatch else 0)
    print("Simulated activation and wrong UUID checks passed")
    volumes["volume2"]["array"] = volumes["volume1"]["array"]
    (host / "storage.local.json").write_text(json.dumps(volumes))
    evaluate(flake, expect_failure=True)
    print("Missing and duplicate inventory rejected")
