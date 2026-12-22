{ config, lib, pkgs, ... }:
let
  folders = [ "data" "disks" ];
  views = map (name: "mars-view-${name}.service") folders;
  secret = config.sops.secrets.smb-kentrino;
  share = path: {
    inherit path;
    "valid users" = "kentrino";
    "guest ok" = "no";
    "read only" = "yes";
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
      volume1 = share "/volume1";
      volume2 = share "/volume2";
    };
  };

  # UGOS left some directories with mode 000. Expose only the selected
  # trees through read-only views inside smbd's mount namespace.
  systemd.services = lib.listToAttrs (map (name:
    let target = "/run/mars-view-${name}";
    in lib.nameValuePair "mars-view-${name}" {
      requires = [ "volume1.mount" ];
      after = [ "volume1.mount" ];
      serviceConfig = {
        RuntimeDirectory = "mars-view-${name}";
        ExecStart = "${pkgs.bindfs}/bin/bindfs -f -o ro,nodev,nosuid,noexec,default_permissions --force-user=kentrino --perms=0000:u+rD /volume1/${name} ${target}";
      };
      postStart = ''
        for i in {1..50}; do
          ${pkgs.util-linux}/bin/mountpoint -q ${target} && exit 0
          sleep 0.1
        done
        exit 1
      '';
    }) folders) // {
    samba-smbd = {
      requires = [ "sops-install-secrets.service" ] ++ views;
      after = [ "sops-install-secrets.service" ] ++ views;
      serviceConfig.BindReadOnlyPaths = map (name:
        "/run/mars-view-${name}:/volume1/${name}") folders;
      unitConfig.RequiresMountsFor = [ "/volume1" "/volume2" ];
      preStart = lib.mkAfter ''
        set -o pipefail
        # smbpasswd reads the new password twice from stdin.
        cat ${secret.path} ${secret.path} | ${config.services.samba.package}/bin/smbpasswd -s -a kentrino
      '';
    };
  };
}
