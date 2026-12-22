{ config, ... }:
let
  mac4 = "100.65.41.8";
  mac6 = "fd7a:115c:a1e0::1438:2909";
  tunnel = config.services.tailscale.interfaceName;
in
{
  networking.useDHCP = true;
  services.tailscale = {
    enable = true;
    # Keep packet filtering in NixOS, including traffic on the tunnel.
    extraSetFlags = [ "--netfilter-mode=off" "--ssh=false" "--accept-dns=false" ];
  };

  services.samba.settings.global."hosts allow" = "127.0.0.1 ::1 ${mac4} ${mac6}";

  networking.firewall = {
    enable = true;
    allowPing = false;
    # Only the management Mac's Tailscale addresses may reach OpenSSH and SMB.
    extraCommands = ''
      iptables -I nixos-fw -i ${tunnel} -s ${mac4}/32 -p tcp -m multiport --dports 22,445 -j nixos-fw-accept
      ip6tables -I nixos-fw -i ${tunnel} -s ${mac6}/128 -p tcp -m multiport --dports 22,445 -j nixos-fw-accept
    '';
  };
}
