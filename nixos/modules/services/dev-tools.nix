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

  environment.etc."mise/config.toml".text = ''
    [settings]
    disable_update_warning = true

    [tools]
    node = "latest"
    python = "latest"
    go = "latest"
    antigravity-cli = "latest"
    codex = "latest"
    claude = "latest"
    "github:0xff-ai/ael" = "0.2.0"
    "npm:@agentclientprotocol/claude-agent-acp" = "0.114.0"
    "npm:acpx" = "0.23.0"
    "pipx:semgrep" = "1.180.0"
  '';

  programs.bash.shellInit = ''
    export PATH="$HOME/.local/share/mise/shims:$PATH"
  '';
  programs.bash.interactiveShellInit = ''
    eval "$(mise activate bash)"
  '';
}
