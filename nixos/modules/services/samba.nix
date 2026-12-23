{ config, lib, pkgs, ... }:
let
  secretKentrino = config.sops.secrets.smb-kentrino;
  secretFamily = config.sops.secrets.smb-family;
  volume1Writable = builtins.elem "volume1" config.mars.storage.writableVolumes;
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
  sops.secrets.smb-family = {
    sopsFile = ../../hosts/mars/smb-family.sops.json;
    format = "binary";
    mode = "0400";
    restartUnits = [ "samba-smbd.service" ];
  };

  services.samba = {
    enable = true;
    nmbd.enable = false;
    winbindd.enable = false;
    settings = {
      global = {
        "server role" = "standalone server";
        "map to guest" = "Never";
        "smb ports" = "445";
        "hosts deny" = "ALL";
        "load printers" = "no";
        "disable spoolss" = "yes";
        "usershare max shares" = "0";
      };
      volume1 = share "volume1";
      volume2 = share "volume2";
      family = {
        path = "/volume1/media/family";
        "valid users" = "kentrino family";
        "guest ok" = "no";
        "read only" = if volume1Writable then "no" else "yes";
        "force group" = "family";
        "create mask" = "0640";
        "directory mask" = "0750";
      };
      personal = {
        path = "/volume1/media/personal";
        "valid users" = "kentrino";
        "guest ok" = "no";
        "read only" = if volume1Writable then "no" else "yes";
        "force group" = "media";
        "create mask" = "0640";
        "directory mask" = "0750";
      };
    };
  };

  systemd.services.samba-smbd = {
    requires = [ "sops-install-secrets.service" ];
    after = [ "sops-install-secrets.service" ];
    # macOS treats a read-only share root as a read-only volume.
    # Protect the legacy trees individually, including files owned by kentrino.
    serviceConfig.ReadOnlyPaths = map (name: "-/volume1/${name}") [
      "app" "docker" "lost+found" "@appstore" "@docker" "@exif"
      "@FileManager" "@home" "@search" "@thumbnail" "@tmp" "@uninstall"
      "@upload" "@video"
    ];
    unitConfig.RequiresMountsFor = [ "/volume1" "/volume2" ];
    preStart = lib.mkAfter ''
      set -o pipefail
      # smbpasswd reads the new password twice from stdin.
      cat ${secretKentrino.path} ${secretKentrino.path} | ${config.services.samba.package}/bin/smbpasswd -s -a kentrino
      cat ${secretFamily.path} ${secretFamily.path} | ${config.services.samba.package}/bin/smbpasswd -s -a family
    '';
  };
}
