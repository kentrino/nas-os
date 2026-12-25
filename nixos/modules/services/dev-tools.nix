{ config, pkgs, ... }:
{
  environment.systemPackages = with pkgs; [
    apm-cli
    codegraph
    gcc
    gh
    gitleaks
    mise
    pkg-config
    ripgrep
    shellcheck
    shfmt
    uv
  ];

  environment.etc."mise/config.toml".source = ./mise.toml;

  # Install into the same per-user data directory as the interactive shims.
  systemd.services.mars-mise = {
    description = "Install pinned mise tools for kentrino";
    wantedBy = [ "multi-user.target" ];
    wants = [ "network-online.target" ];
    after = [ "network-online.target" ];
    restartTriggers = [ ./mise.toml ];
    path = with pkgs; [
      curl
      gcc
      git
      uv
      gnutar
      gzip
      xz
      unzip
      bash
      coreutils
    ];
    environment = {
      MISE_GLOBAL_CONFIG_FILE = "/etc/mise/config.toml";
      inherit (config.environment.variables) NIX_LD NIX_LD_LIBRARY_PATH;
    };
    serviceConfig = {
      Type = "oneshot";
      User = "kentrino";
      RemainAfterExit = true;
      TimeoutStartSec = "20min";
      ExecStart = "${pkgs.mise}/bin/mise install";
    };
  };

  programs = {
    git = {
      enable = true;
      config = {
        init.defaultBranch = "main";
        user = {
          name = "kentrino";
          email = "kento@hane.dad";
        };
      };
    };

    # Allow prebuilt dynamically-linked binaries installed by mise to run on NixOS.
    nix-ld.enable = true;

    bash = {
      shellInit = ''
        export PATH="$HOME/.local/share/mise/shims:$PATH"
      '';
      interactiveShellInit = ''
        eval "$(mise activate bash)"
      '';
    };
  };
}
