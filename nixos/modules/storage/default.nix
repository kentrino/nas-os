{ config, lib, pkgs, ... }:
let
  cfg = config.mars.storage;
  names = [ "volume1" "volume2" ];
  mode = if cfg.readOnly then "ro" else "rw";
  volumes = cfg.volumes;
  values = builtins.attrValues volumes;
  members = lib.concatMap (v: builtins.attrValues v.members) values;
  unique = key: xs: lib.length (lib.unique (map (x: x.${key}) xs)) == lib.length xs;
  uuid = lib.types.strMatching "[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}";
  mdUuid = lib.types.strMatching "[0-9a-fA-F]{8}(:[0-9a-fA-F]{8}){3}";
  member = lib.types.submodule {
    options = {
      partUuid = lib.mkOption { type = lib.types.either uuid (lib.types.strMatching "[0-9a-fA-F]{8}-[0-9a-fA-F]{2}"); };
      uuid = lib.mkOption { type = mdUuid; };
      bytes = lib.mkOption { type = lib.types.ints.positive; };
    };
  };
  volume = lib.types.submodule {
    options = {
      array = lib.mkOption { type = mdUuid; };
      mapper = lib.mkOption { type = lib.types.strMatching "[A-Za-z0-9_]+-[A-Za-z0-9_]+"; };
      fsUuid = lib.mkOption { type = uuid; };
      members = lib.mkOption { type = lib.types.attrsOf member; };
    };
  };
  valid = builtins.attrNames volumes == names
    && lib.all (v: builtins.attrNames v.members == [ "0" "1" ]
      && v.members."0".bytes == v.members."1".bytes) values
    && lib.all (key: unique key values) [ "array" "fsUuid" "mapper" ]
    && lib.all (key: unique key members) [ "partUuid" "uuid" ];
  manifest = pkgs.writeText "mars-volumes.json" (builtins.toJSON volumes);
in {
  options.mars.storage = {
    enable = lib.mkEnableOption "the existing mars RAID1 data volumes";
    readOnly = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = "Assemble and mount data volumes read-only without ext4 journal replay.";
    };
    volumes = lib.mkOption {
      type = lib.types.attrsOf volume;
      default = {};
      description = "Two RAID1 mirrors verified against the migration backups.";
    };
  };

  config = lib.mkMerge [
    {
      # No initrd assembly or generic mdadm scanning, even in production.
      boot.swraid.enable = false;
      boot.initrd.services.lvm.enable = false;
      services.lvm.enable = cfg.enable;
      boot.kernelParams = [ "raid=noautodetect" "systemd.gpt_auto=0" ]
        ++ lib.optional (!cfg.enable) "module_blacklist=md_mod,raid1";
      services.udisks2.enable = false;
      assertions = [
        {
          assertion = !cfg.enable || valid;
          message = "mars.storage requires two distinct verified RAID1 pairs. Run ./install-script/src/mars.ts storage.";
        }
      ];
    }
    (lib.mkIf (cfg.enable && valid) {
      boot.kernelModules = [ "raid1" "dm_mod" ];
      environment.systemPackages = [ pkgs.mdadm pkgs.lvm2 ];
      environment.etc."lvm/lvm.conf".text = lib.mkForce ''
        activation {
          auto_activation_volume_list = []
          ${lib.optionalString cfg.readOnly ''
            read_only_volume_list = ${builtins.toJSON (map (v: lib.replaceStrings ["-"] ["/"] v.mapper) values)}
          ''}
        }
      '';
      systemd.services.mars-storage = {
        description = "Verify and assemble the two existing mars mirrors (${mode})";
        after = [ "systemd-udev-trigger.service" "systemd-modules-load.service" ];
        path = [ pkgs.coreutils pkgs.gawk pkgs.jq pkgs.mdadm pkgs.lvm2 pkgs.util-linux pkgs.systemd pkgs.python3 ];
        serviceConfig = {
          Type = "oneshot";
          RemainAfterExit = true;
          RuntimeDirectory = "mars-storage";
          RuntimeDirectoryMode = "0700";
          ExecStart = "${pkgs.bash}/bin/bash ${./activate.sh} ${manifest} ${mode} ${./readonly-header.py}";
        };
      };
      systemd.mounts = map (name: {
        what = if cfg.readOnly then "/dev/mapper/mars-ro-${name}" else "/dev/mapper/${volumes.${name}.mapper}";
        where = "/${name}";
        type = "ext4";
        options = "nofail,${if cfg.readOnly then "ro,noload,nodev,nosuid,noexec" else "rw"}";
        wantedBy = [ "multi-user.target" ];
        requires = [ "mars-storage.service" ];
        after = [ "mars-storage.service" ];
      }) names;
    })
  ];
}
