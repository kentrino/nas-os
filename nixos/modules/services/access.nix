{ lib, ... }:
{
  # Keep secret decryption out of system activation so SSH recovery can start.
  sops.useSystemdActivation = true;
  sops.age.keyFile = "/var/lib/sops-nix/key.txt";
  sops.age.sshKeyPaths = [];
  sops.gnupg.sshKeyPaths = [];
  sops.secrets.mars-admin = {
    format = "binary";
    mode = "0400";
  };

  services.openssh = {
    enable = true;
    openFirewall = true;
    authorizedKeysFiles = lib.mkForce [
      "/run/secrets/mars-admin"
      "/var/lib/mars-recovery/authorized_keys"
    ];
    settings = {
      AllowUsers = [ "root" ];
      PermitRootLogin = "prohibit-password";
      AuthenticationMethods = "publickey";
      PasswordAuthentication = false;
      KbdInteractiveAuthentication = false;
    };
  };
}
