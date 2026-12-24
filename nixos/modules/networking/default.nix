{ config, ... }:
let
  mac4 = "100.65.41.8";
  mac6 = "fd7a:115c:a1e0::1438:2909";
  tunnel = config.services.tailscale.interfaceName;
  servicePorts = "80,443,445,7297";
in
{
  networking.useDHCP = true;
  services.tailscale = {
    enable = true;
    # Keep packet filtering in NixOS, including traffic on the tunnel.
    extraSetFlags = [ "--netfilter-mode=off" "--ssh=false" "--accept-dns=false" ];
  };

  services.samba.settings.global."hosts allow" = "127.0.0.1 ::1 100.64.0.0/10 fd7a:115c:a1e0::/48";

  networking.firewall = {
    enable = true;
    allowPing = false;
    # OpenSSH stays restricted to the management Mac; SMB, Caddy HTTPS, and Rex Tailscale Serve are open within Tailscale.
    extraCommands = ''
      iptables -I nixos-fw -i ${tunnel} -s ${mac4}/32 -p tcp --dport 22 -j nixos-fw-accept
      ip6tables -I nixos-fw -i ${tunnel} -s ${mac6}/128 -p tcp --dport 22 -j nixos-fw-accept
      iptables -I nixos-fw -i ${tunnel} -p tcp -m multiport --dports ${servicePorts} -j nixos-fw-accept
      ip6tables -I nixos-fw -i ${tunnel} -p tcp -m multiport --dports ${servicePorts} -j nixos-fw-accept
    '';
  };
}
