{ config, lib, pkgs, ... }:
{
  imports = [
    ./disk.nix
    ../../modules/networking
    ../../modules/services/access.nix
    ../../modules/storage
  ];

  mars.storage = {
    enable = false;
    readOnly = true;
    volumes = lib.mkIf (config.mars.storage.enable && builtins.pathExists ./storage.local.json)
      (builtins.fromJSON (builtins.readFile ./storage.local.json));
  };

  sops.secrets.mars-admin.sopsFile = ./admin.sops.json;
  system.stateVersion = "26.05";
  networking.hostName = "mars";
  time.timeZone = "Asia/Tokyo";
  nix.settings.experimental-features = [ "nix-command" "flakes" ];

  boot.loader.systemd-boot = {
    enable = true;
    configurationLimit = 8;
  };
  boot.loader.efi.canTouchEfiVariables = true;
  boot.initrd.availableKernelModules = [
    "nvme" "vmd" "xhci_pci" "usbhid" "usb_storage" "sd_mod" "ahci"
  ];
  hardware.enableRedistributableFirmware = true;
  hardware.cpu.intel.updateMicrocode = true;

  environment.systemPackages = with pkgs; [
    ethtool pciutils smartmontools nvme-cli lm_sensors efibootmgr jq
  ];
}
