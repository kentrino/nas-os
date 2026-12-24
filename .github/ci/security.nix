c:
let
  fw = c.networking.firewall;
  ssh = c.services.openssh;
  samba = c.services.samba.settings;
  closed = rules: rules.allowedTCPPorts == [ ] && rules.allowedTCPPortRanges == [ ];
  # Ignore NixOS-generated NAT cleanup and check the actual accept rules.
  accepts = builtins.filter (
    s: builtins.isString s && builtins.match ".*-j (ACCEPT|nixos-fw-accept).*" s != null
  ) (builtins.split "\n" fw.extraCommands);
  expected = [
    "iptables -I nixos-fw -i tailscale0 -s 100.65.41.8/32 -p tcp --dport 22 -j nixos-fw-accept"
    "ip6tables -I nixos-fw -i tailscale0 -s fd7a:115c:a1e0::1438:2909/128 -p tcp --dport 22 -j nixos-fw-accept"
    "iptables -I nixos-fw -i tailscale0 -p tcp -m multiport --dports 80,443,445,7297 -j nixos-fw-accept"
    "ip6tables -I nixos-fw -i tailscale0 -p tcp -m multiport --dports 80,443,445,7297 -j nixos-fw-accept"
  ];
in
assert fw.enable && closed fw && builtins.all closed (builtins.attrValues fw.interfaces);
assert fw.trustedInterfaces == [ "lo" ];
assert
  c.services.tailscale.enable
  && builtins.elem "--netfilter-mode=off" c.services.tailscale.extraSetFlags;
assert builtins.sort builtins.lessThan accepts == builtins.sort builtins.lessThan expected;
assert ssh.enable && !ssh.openFirewall && ssh.settings.AuthenticationMethods == "publickey";
assert !ssh.settings.PasswordAuthentication && !ssh.settings.KbdInteractiveAuthentication;
assert ssh.authorizedKeysFiles == [ "/run/secrets/mars-%u" ];
assert c.sops.secrets.mars-root.sopsFile != c.sops.secrets.mars-kentrino.sopsFile;
assert samba.global."map to guest" == "Never" && samba.global."hosts deny" == "ALL";
assert builtins.all (name: samba.${name}."guest ok" == "no") [
  "volume1"
  "volume2"
];
assert !c.boot.swraid.enable && !c.boot.initrd.services.lvm.enable;
assert builtins.any (pkg: pkg.pname == "ext4-ugos") c.boot.extraModulePackages;
assert c.systemd.services ? mars-update-listener && c.systemd.services ? mars-auto-update;
assert c.systemd.services.mars-auto-update.serviceConfig.StateDirectoryMode == "0700";
assert c.systemd.services.mars-auto-update.serviceConfig.TimeoutStartSec == "30m";
assert c.sops.secrets.ntfy-trigger.mode == "0400" && c.sops.secrets.ntfy-alert.mode == "0400";
assert c.nix.gc.automatic;
true
