{
  description = "mars NixOS on the internal NVMe";
  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.05";
    disko.url = "github:nix-community/disko";
    disko.inputs.nixpkgs.follows = "nixpkgs";
    sops-nix.url = "github:Mic92/sops-nix";
    sops-nix.inputs.nixpkgs.follows = "nixpkgs";
    nixos-anywhere.url = "github:nix-community/nixos-anywhere";
    nixos-anywhere.inputs.nixpkgs.follows = "nixpkgs";
    nixos-anywhere.inputs.disko.follows = "disko";
  };
  outputs = { nixpkgs, disko, sops-nix, nixos-anywhere, ... }: {
    nixosConfigurations.mars = nixpkgs.lib.nixosSystem {
      system = "x86_64-linux";
      modules = [
        disko.nixosModules.disko
        sops-nix.nixosModules.sops
        ./disk.nix
        ./configuration.nix
      ];
    };
    packages = nixpkgs.lib.genAttrs [ "aarch64-darwin" "x86_64-linux" ]
      (system: { installer = nixos-anywhere.packages.${system}.default; });
  };
}
