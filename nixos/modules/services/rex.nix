{ ... }:
{
  services.rex.loginServer = {
    enable = true;
    tailscaleServe.enable = true;
    accounts.kentrino.principals = [
      "tailscale:kentrino@github"
    ];
    defaults = {
      "tailscale:kentrino@github" = "kentrino";
    };
  };

  # Keep kentrino user sessions alive after SSH disconnects.
  users.users.kentrino.linger = true;

  # NixOS resets PATH on shell startup; keep REX_BIN_DIR ahead of it.
  environment.interactiveShellInit = ''
    if [ -n "$REX_BIN_DIR" ]; then
      export PATH="$REX_BIN_DIR:$PATH"
    fi
  '';
}
