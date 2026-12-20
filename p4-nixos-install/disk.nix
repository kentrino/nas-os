{
  # The rescue preflight verifies the physical identity before deployment.
  disko.devices.disk.os = {
    type = "disk";
    device =
      let
        id = builtins.match "(/dev/disk/by-id/nvme-eui[.][0-9a-f]{16})\n?" (builtins.readFile ./os-device.local);
      in
      if id == null then throw "Invalid NVMe by-id path in os-device.local"
      else if builtins.hashString "sha256" (builtins.head id) != "0a7a1ea84988f5951472a8d910852fa4a042036b3c13904291045a58f24b3499"
      then throw "NVMe identity does not match mars"
      else builtins.head id;
    content = {
      type = "gpt";
      partitions = {
        ESP = {
          priority = 1;
          type = "EF00";
          size = "1G";
          content = {
            type = "filesystem";
            format = "vfat";
            mountpoint = "/boot";
            mountOptions = [ "umask=0077" ];
          };
        };
        root = {
          size = "100%";
          content = {
            type = "filesystem";
            format = "ext4";
            mountpoint = "/";
          };
        };
      };
    };
  };
}
