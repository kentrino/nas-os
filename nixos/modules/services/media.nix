{ config, lib, pkgs, ... }:
let
  volume1Writable = config.mars.storage.enable && builtins.elem "volume1" config.mars.storage.writableVolumes;
  volume2Writable = config.mars.storage.enable && builtins.elem "volume2" config.mars.storage.writableVolumes;

  familyReadOnlyDirs = [
    "/volume1/media/family"
    "/volume1/media/family/videos"
    "/volume1/media/family/videos/movies"
    "/volume1/media/family/videos/shows"
    "/volume1/media/family/videos/home"
    "/volume1/media/family/photos"
    "/volume1/media/family/photos/library"
    "/volume1/media/family/comics"
    "/volume1/media/family/comics/manga"
    "/volume1/media/family/comics/magazines"
  ];
  familyWritableDirs = [
    "/volume1/media/family/photos/imports"
    "/volume1/media/family/inbox"
  ];
  personalDirs = [
    "/volume1/media/personal"
    "/volume1/media/personal/videos"
    "/volume1/media/personal/videos/movies"
    "/volume1/media/personal/videos/shows"
    "/volume1/media/personal/videos/clips"
    "/volume1/media/personal/photos"
    "/volume1/media/personal/photos/library"
    "/volume1/media/personal/photos/illustrations"
    "/volume1/media/personal/comics"
    "/volume1/media/personal/comics/manga"
    "/volume1/media/personal/comics/doujin"
  ];
in
{
  # Intel Alder Lake (Pentium Gold 8505) hardware transcoding (QSV / VAAPI)
  hardware.graphics = {
    enable = true;
    extraPackages = with pkgs; [
      intel-media-driver
      vpl-gpu-rt
      intel-compute-runtime
    ];
  };

  # Guard 7.5 GiB RAM when running Immich ML + Jellyfin + Komga together
  zramSwap.enable = true;

  # Video server
  services.jellyfin = {
    enable = true;
    openFirewall = false;
    hardwareAcceleration = {
      enable = true;
      type = "qsv";
      device = "/dev/dri/renderD128";
    };
    transcoding = {
      enableHardwareEncoding = true;
      enableIntelLowPowerEncoding = false;
    };
  };
  users.users.jellyfin.extraGroups = [ "family" "media" "render" "video" ];
  systemd.services.jellyfin = {
    unitConfig.RequiresMountsFor = [ "/volume1" ];
    serviceConfig.ReadOnlyPaths = [ "-/volume1/media" ];
  };

  # Photo server
  services.immich = {
    enable = true;
    host = "127.0.0.1";
    port = 2283;
    openFirewall = false;
    mediaLocation = "/volume1/immich";
    accelerationDevices = [ "/dev/dri/renderD128" ];
  };
  users.users.immich.extraGroups = [ "family" "media" "render" "video" ];
  systemd.services.immich-server = {
    unitConfig.RequiresMountsFor = [ "/volume1" ];
    serviceConfig.ReadOnlyPaths = [ "-/volume1/media" ];
  };
  systemd.services.immich-machine-learning.serviceConfig.MemoryHigh = "2G";

  # Comic server
  services.komga = {
    enable = true;
    openFirewall = false;
    settings.server = {
      address = "127.0.0.1";
      port = 25600;
    };
  };
  users.users.komga.extraGroups = [ "family" "media" ];
  systemd.services.komga = {
    unitConfig.RequiresMountsFor = [ "/volume1" ];
    serviceConfig = {
      ReadOnlyPaths = [ "-/volume1/media" ];
      MemoryHigh = "1G";
    };
  };

  # Wildcard TLS certificate (*.mars.hane.dad) via Cloudflare DNS-01
  sops.secrets.cloudflare-dns = {
    sopsFile = ../../hosts/mars/cloudflare-dns.sops.json;
    format = "binary";
    mode = "0400";
  };
  security.acme = {
    acceptTerms = true;
    certs."mars.hane.dad" = {
      domain = "*.mars.hane.dad";
      dnsProvider = "cloudflare";
      dnsResolver = "1.1.1.1:53";
      environmentFile = config.sops.secrets.cloudflare-dns.path;
      group = config.services.caddy.group;
      reloadServices = [ "caddy.service" ];
    };
  };

  # HTTPS reverse proxy over Tailscale
  services.caddy = {
    enable = true;
    openFirewall = false;
    virtualHosts."*.mars.hane.dad".extraConfig = ''
      tls /var/lib/acme/mars.hane.dad/fullchain.pem /var/lib/acme/mars.hane.dad/key.pem

      @jelly host jelly.mars.hane.dad
      handle @jelly {
        reverse_proxy 127.0.0.1:8096
      }

      @photos host photos.mars.hane.dad
      handle @photos {
        reverse_proxy 127.0.0.1:2283
      }

      @comics host comics.mars.hane.dad
      handle @comics {
        reverse_proxy 127.0.0.1:25600
      }

      handle {
        abort
      }
    '';
  };
  systemd.services.caddy = {
    after = [ "acme-mars.hane.dad.service" ];
    wants = [ "acme-mars.hane.dad.service" ];
  };

  # Daily PostgreSQL dump for Immich on the separate RAID1 array (/volume2)
  services.postgresqlBackup = {
    enable = true;
    databases = [ "immich" ];
    location = "/volume2/backups/postgres";
    startAt = "*-*-* 04:00:00";
    compression = "zstd";
  };
  systemd.services.postgresqlBackup-immich = {
    requires = lib.optional volume2Writable "mars-media-dirs.service";
    after = lib.optional volume2Writable "mars-media-dirs.service";
    unitConfig.RequiresMountsFor = [ "/volume2" ];
  };

  # Ensure media, Immich, and backup directories exist with intended permissions after mount
  systemd.services.mars-media-dirs = lib.mkIf (volume1Writable || volume2Writable) {
    description = "Ensure media, Immich, and backup directories exist on mounted volumes";
    wantedBy = [ "multi-user.target" ];
    before = [
      "samba-smbd.service"
      "jellyfin.service"
      "immich-server.service"
      "komga.service"
      "postgresqlBackup-immich.service"
    ];
    unitConfig.RequiresMountsFor =
      lib.optional volume1Writable "/volume1"
      ++ lib.optional volume2Writable "/volume2";
    serviceConfig = {
      Type = "oneshot";
      RemainAfterExit = true;
    };
    script = ''
      set -euo pipefail
      ${lib.optionalString volume1Writable ''
        install -d -m 0755 -o root -g root /volume1/media
        ${lib.concatMapStringsSep "\n" (d: "install -d -m 0750 -o kentrino -g family ${lib.escapeShellArg d}") familyReadOnlyDirs}
        ${lib.concatMapStringsSep "\n" (d: "install -d -m 2770 -o kentrino -g family ${lib.escapeShellArg d}") familyWritableDirs}
        ${lib.concatMapStringsSep "\n" (d: "install -d -m 0750 -o kentrino -g media ${lib.escapeShellArg d}") personalDirs}
        install -d -m 0750 -o immich -g immich /volume1/immich
      ''}
      ${lib.optionalString volume2Writable ''
        ${pkgs.acl}/bin/setfacl -m u:postgres:--x /volume2
        install -d -m 0755 -o root -g root /volume2/backups
        install -d -m 0700 -o postgres -g postgres /volume2/backups/postgres
      ''}
    '';
  };
}
