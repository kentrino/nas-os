{ pkgs, kernel }:
{
  ext4 = pkgs.stdenv.mkDerivation {
    pname = "ext4-ugos";
    inherit (kernel) version src;
    nativeBuildInputs = kernel.moduleBuildDependencies;
    unpackPhase = ''
      tar xf "$src" --strip-components=1 --wildcards '*/fs/ext4'
    '';
    patches = [ ./ugos-fs.patch ];
    buildPhase = ''
      make -j"$NIX_BUILD_CORES" -C ${kernel.dev}/lib/modules/${kernel.modDirVersion}/build \
        M="$PWD/fs/ext4" modules
    '';
    installPhase = ''
      install -Dm644 fs/ext4/ext4.ko "$out/lib/modules/${kernel.modDirVersion}/updates/ext4.ko"
    '';
  };

  tools = pkgs.e2fsprogs.overrideAttrs (prev: {
    patches = (prev.patches or []) ++ [ ./ugos-lib.patch ];
  });
}
