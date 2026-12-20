{ lib, pkgs, ... }:
{
  system.stateVersion = "26.05";
  networking.hostName = "mars";
  networking.useDHCP = true;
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

  # Keep the UGOS arrays inactive until the separate storage migration.
  boot.swraid.enable = false;
  boot.kernelParams = [ "module_blacklist=md_mod,raid1" "raid=noautodetect" "systemd.gpt_auto=0" ];
  services.udisks2.enable = false;

  sops.age.keyFile = "/var/lib/sops-nix/key.txt";
  sops.age.sshKeyPaths = [];
  sops.gnupg.sshKeyPaths = [];
  sops.secrets.mars-admin = {
    sopsFile = ./admin.sops.json;
    format = "binary";
    mode = "0400";
  };

  services.openssh = {
    enable = true;
    openFirewall = true;
    authorizedKeysFiles = lib.mkForce [ "/run/secrets/mars-admin" ];
    settings = {
      AllowUsers = [ "root" ];
      PermitRootLogin = "prohibit-password";
      AuthenticationMethods = "publickey";
      PasswordAuthentication = false;
      KbdInteractiveAuthentication = false;
    };
  };
  environment.systemPackages = with pkgs; [
    ethtool pciutils smartmontools nvme-cli lm_sensors efibootmgr jq
  ];
}
