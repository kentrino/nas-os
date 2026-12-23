{
  description = "mars offline rescue ISO";
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.05";
  outputs = { nixpkgs, ... }: {
    nixosConfigurations.rescue = nixpkgs.lib.nixosSystem {
      system = "x86_64-linux";
      modules = [ ./rescue.nix ];
    };
  };
}
