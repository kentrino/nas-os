{ pkgs, ... }:
{
  environment.systemPackages = with pkgs; [
    apm-cli
    codegraph
    gh
    git
    gitleaks
    mise
    ripgrep
    shellcheck
    shfmt
    uv
  ];

  # Allow prebuilt dynamically-linked binaries installed by mise to run on NixOS.
  programs.nix-ld.enable = true;

  environment.etc."mise/config.toml".source = ./mise.toml;

  # Install into the same per-user data directory as the interactive shims.
  systemd.services.mars-mise = {
    description = "Install pinned mise tools for kentrino";
    wantedBy = [ "multi-user.target" ];
    wants = [ "network-online.target" ];
    after = [ "network-online.target" ];
    restartTriggers = [ ./mise.toml ];
    path = with pkgs; [ git uv gnutar gzip xz unzip bash coreutils ];
    environment.MISE_GLOBAL_CONFIG_FILE = "/etc/mise/config.toml";
    serviceConfig = {
      Type = "oneshot";
      User = "kentrino";
      RemainAfterExit = true;
      TimeoutStartSec = "20min";
      ExecStart = "${pkgs.mise}/bin/mise install";
    };
  };

  programs.bash.shellInit = ''
    export PATH="$HOME/.local/share/mise/shims:$PATH"
  '';
  programs.bash.interactiveShellInit = ''
    eval "$(mise activate bash)"
  '';
}
