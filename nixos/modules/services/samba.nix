{ config, lib, pkgs, ... }:
let
  secret = config.sops.secrets.smb-kentrino;
  share = name: {
    path = "/${name}";
    "valid users" = "kentrino";
    "guest ok" = "no";
    "read only" = if builtins.elem name config.mars.storage.writableVolumes then "no" else "yes";
    "create mask" = "0640";
    "directory mask" = "0750";
  };
in
{
  sops.secrets.smb-kentrino = {
    sopsFile = ../../hosts/mars/smb-kentrino.sops.json;
    format = "binary";
    mode = "0400";
    restartUnits = [ "samba-smbd.service" ];
  };

  networking.firewall.interfaces.enp1s0.allowedTCPPorts = [ 445 ];
  services.samba = {
    enable = true;
    nmbd.enable = false;
    winbindd.enable = false;
    settings = {
      global = {
        "server role" = "standalone server";
        "map to guest" = "Never";
        "smb ports" = "445";
        "hosts allow" = "127.0.0.1 192.168.0.0/24";
        "hosts deny" = "ALL";
        "load printers" = "no";
        "disable spoolss" = "yes";
        "usershare max shares" = "0";
      };
      volume1 = share "volume1";
      volume2 = share "volume2";
    };
  };

  systemd.services.samba-smbd = {
    requires = [ "sops-install-secrets.service" ];
    after = [ "sops-install-secrets.service" ];
    # Keep UGOS system directories outside the writable SMB paths.
    serviceConfig.ReadOnlyPaths = [ "/volume1" ];
    serviceConfig.ReadWritePaths = [ "/volume1/data" "/volume1/disks" ];
    unitConfig.RequiresMountsFor = [ "/volume1" "/volume2" ];
    preStart = lib.mkAfter ''
      set -o pipefail
      # smbpasswd reads the new password twice from stdin.
      cat ${secret.path} ${secret.path} | ${config.services.samba.package}/bin/smbpasswd -s -a kentrino
    '';
  };
}
