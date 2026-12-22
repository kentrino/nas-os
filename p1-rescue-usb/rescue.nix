{ config, modulesPath, lib, pkgs, ... }:
{
  imports = [ (modulesPath + "/installer/cd-dvd/installation-cd-minimal.nix") ];
  # GRUB can boot both the ISO and its extracted FAT32 contents.
  isoImage.volumeID = "MARSRESCUE";
  fileSystems = lib.mkForce (config.lib.isoFileSystems // { "/iso" = {
    device = "/dev/disk/by-label/MARSRESCUE";
    fsType = "auto";
    options = [ "ro" ];
    neededForBoot = true;
    noCheck = true;
  }; });

  networking.hostName = "mars-rescue";
  networking.useDHCP = lib.mkForce true;
  services.openssh = {
    enable = true;
    settings = {
      PermitRootLogin = lib.mkForce "prohibit-password";
      AuthenticationMethods = "publickey";
      AllowUsers = [ "root" ];
      PasswordAuthentication = lib.mkForce false;
      KbdInteractiveAuthentication = lib.mkForce false;
    };
  };
  users.users.root.openssh.authorizedKeys.keyFiles = [ ./rescue.pub ];

  # Inspect RAID superblocks directly without assembling the arrays.
  boot.swraid.enable = lib.mkForce false;
  boot.kernelParams = [ "module_blacklist=md_mod,raid1" "raid=noautodetect" "systemd.gpt_auto=0" ];
  swapDevices = lib.mkForce [];
  services.udisks2.enable = lib.mkForce false;
  environment.systemPackages = with pkgs; [
    mdadm lvm2 gptfdisk smartmontools nvme-cli efibootmgr
    pciutils ethtool lm_sensors zstd ddrescue jq nodejs_24 e2fsprogs
  ];
}
