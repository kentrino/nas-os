{ config, ... }:
let
  tunnel = config.services.tailscale.interfaceName;
in
{
  networking.useDHCP = true;
  services.tailscale = {
    enable = true;
    # Keep packet filtering in NixOS, including the LAN-only SMB rule.
    extraSetFlags = [ "--netfilter-mode=off" "--ssh=false" "--accept-dns=false" ];
  };

  networking.firewall = {
    enable = true;
    # Only the management Mac's Tailscale addresses may reach OpenSSH.
    extraCommands = ''
      iptables -I nixos-fw -i ${tunnel} -s 100.65.41.8/32 -p tcp --dport 22 -j nixos-fw-accept
      ip6tables -I nixos-fw -i ${tunnel} -s fd7a:115c:a1e0::1438:2909/128 -p tcp --dport 22 -j nixos-fw-accept
    '';
  };
}
