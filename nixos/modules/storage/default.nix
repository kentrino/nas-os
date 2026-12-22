{ config, lib, pkgs, ... }:
let
  ugos = import ./ugos.nix { inherit pkgs; inherit (config.boot.kernelPackages) kernel; };
  cfg = config.mars.storage;
  names = [ "volume1" "volume2" ];
  readOnly = name: !(builtins.elem name cfg.writableVolumes);
  protected = builtins.filter readOnly names;
  modes = lib.concatMapStringsSep " " (name: if readOnly name then "ro" else "rw") names;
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
    writableVolumes = lib.mkOption {
      type = lib.types.listOf (lib.types.enum names);
      default = [];
      description = "Only promote the listed volumes after both mirrors pass verification.";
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
      boot.extraModulePackages = [ ugos.ext4 ];
      environment.systemPackages = [ pkgs.mdadm pkgs.lvm2 (lib.hiPrio ugos.tools.bin) ];
      environment.etc."lvm/lvm.conf".text = lib.mkForce ''
        activation {
          auto_activation_volume_list = []
          ${lib.optionalString (protected != []) ''
            read_only_volume_list = ${builtins.toJSON (map (name: lib.replaceStrings ["-"] ["/"] volumes.${name}.mapper) protected)}
          ''}
        }
      '';
      systemd.services.mars-storage = {
        description = "Verify and assemble the two existing mars mirrors (${modes})";
        after = [ "systemd-udev-trigger.service" "systemd-modules-load.service" ];
        path = [ pkgs.coreutils pkgs.gawk pkgs.jq pkgs.mdadm pkgs.lvm2 pkgs.util-linux pkgs.systemd ];
        serviceConfig = {
          Type = "oneshot";
          RemainAfterExit = true;
          ExecStart = "${pkgs.bash}/bin/bash ${./activate.sh} ${manifest} ${modes}";
        };
      };
      systemd.mounts = map (name: {
        what = "/dev/mapper/${volumes.${name}.mapper}";
        where = "/${name}";
        type = "ext4";
        options = "nofail,ugos,${if readOnly name then "ro,noload,nodev,nosuid,noexec" else "rw,nodev,nosuid,noexec"}";
        wantedBy = [ "multi-user.target" ];
        requires = [ "mars-storage.service" ];
        after = [ "mars-storage.service" ];
      }) names;
    })
  ];
}
