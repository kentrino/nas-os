{ config, lib, ... }:
{
  sops.useSystemdActivation = true;
  sops.age.keyFile = "/var/lib/sops-nix/key.txt";
  sops.age.sshKeyPaths = [];
  sops.gnupg.sshKeyPaths = [];
  sops.secrets.mars-admin = {
    format = "binary";
    mode = "0400";
  };
  users.groups.family = {};
  users.groups.media = {};

  users.users.kentrino = {
    isNormalUser = true;
    uid = 1000;
    extraGroups = [ "wheel" "family" "media" ];
    hashedPasswordFile = config.sops.secrets.kentrino-password.path;
  };
  users.users.family = {
    isSystemUser = true;
    uid = 1001;
    group = "family";
    shell = "/run/current-system/sw/bin/nologin";
    description = "Family SMB-only account";
  };
  security.sudo.wheelNeedsPassword = true;
  sops.secrets.kentrino-password = {
    sopsFile = ../../hosts/mars/kentrino-password.sops.json;
    format = "binary";
    neededForUsers = true;
  };
  sops.secrets.mars-kentrino = {
    sopsFile = config.sops.secrets.mars-admin.sopsFile;
    format = "binary";
    owner = "kentrino";
    mode = "0400";
  };

  services.openssh = {
    enable = true;
    openFirewall = false;
    authorizedKeysFiles = lib.mkForce [
      "/run/secrets/mars-admin"
      "/run/secrets/mars-%u"
    ];
    settings = {
      AllowUsers = [ "root" "kentrino" ];
      PermitRootLogin = "prohibit-password";
      AuthenticationMethods = "publickey";
      PasswordAuthentication = false;
      KbdInteractiveAuthentication = false;
    };
  };
}
