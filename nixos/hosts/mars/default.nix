{ config, lib, pkgs, ... }:
{
  imports = [
    ./disk.nix
    ../../modules/networking
    ../../modules/services/access.nix
    ../../modules/services/auto-update.nix
    ../../modules/services/media.nix
    ../../modules/services/media-provision.nix
    ../../modules/services/rex.nix
    ../../modules/services/samba.nix
    ../../modules/storage
  ];

  mars.storage = {
    enable = true;
    writableVolumes = [ "volume1" "volume2" ];
    volumes = lib.mkIf (config.mars.storage.enable && builtins.pathExists ./storage.local.json)
      (builtins.fromJSON (builtins.readFile ./storage.local.json));
  };

  sops.secrets.mars-root.sopsFile = ./admin.sops.json;
  sops.secrets.root-password = {
    sopsFile = ./root-password.sops.json;
    format = "binary";
    neededForUsers = true;
  };
  users.mutableUsers = false;
  users.users.root.hashedPasswordFile = config.sops.secrets.root-password.path;
  system.stateVersion = "26.05";
  networking.hostName = "mars";
  time.timeZone = "Asia/Tokyo";
  nix.settings.experimental-features = [ "nix-command" "flakes" ];
  nix.settings.auto-optimise-store = true;
  nix.gc = {
    automatic = true;
    dates = "weekly";
    options = "--delete-older-than 30d";
  };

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
    codex git gh mise ripgrep
  ];

  # Allow prebuilt dynamically-linked binaries installed by mise to run on NixOS.
  programs.nix-ld.enable = true;

  programs.bash.shellInit = ''
    export PATH="$HOME/.local/share/mise/shims:$PATH"
  '';
  programs.bash.interactiveShellInit = ''
    eval "$(mise activate bash)"
  '';
}
