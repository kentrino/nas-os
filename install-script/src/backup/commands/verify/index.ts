import { defineCommand, type CommandContext } from "hacksh";
import { verifyUsb } from "./usb";
import { pair, ip } from "@/lib/args";
import { verifyBackup } from "./verify";

const schema = pair.extend({
  usbIp: ip.optional().meta({ env: false, description: "レスキュー NAS 上で USB の P3 名を検証" }),
});

async function run({ args }: CommandContext<typeof schema>) {
  if (args.usbIp) return verifyUsb(args.usbIp, ...args.positionals);
  await verifyBackup(...args.positionals);
}

export const verifyCommand = defineCommand({
  description: "P0 と P3 のバックアップを照合",
  args: schema,
  run,
});
