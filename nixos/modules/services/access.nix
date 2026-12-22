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
  users.users.kentrino = {
    isNormalUser = true;
    uid = 1000;
    extraGroups = [ "wheel" ];
  };
  security.sudo.extraRules = [
    {
      users = [ "kentrino" ];
      commands = [ { command = "ALL"; options = [ "NOPASSWD" ]; } ];
    }
  ];
  sops.secrets.mars-kentrino = {
    sopsFile = config.sops.secrets.mars-admin.sopsFile;
    format = "binary";
    owner = "kentrino";
    mode = "0400";
  };

  services.openssh = {
    enable = true;
    openFirewall = true;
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
