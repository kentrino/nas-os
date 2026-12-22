export function artifactHash(manifest: string) {
  const expected = /^([a-fA-F0-9]{64})  mars-rescue\.iso\.age$/.exec(manifest.trim());
  if (!expected) throw new Error("SHA256SUMS の形式が不正です");
  return expected[1].toLowerCase();
}
