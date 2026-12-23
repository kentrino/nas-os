import { defineCommand } from "hacksh";
import { usbCommand } from "./usb/command";
import { testCommand } from "./test";
import { checkCommand } from "./check";
import { buildCommand } from "./build";
import { downloadCommand } from "./download";
import { backupCommand } from "./backup";
import { installCommand } from "./install";
import { storageCommand } from "./storage";

export const main = defineCommand({
  name: "mars",
  description: "mars のバックアップと NixOS 導入",
  subCommands: {
    usb: usbCommand,
    test: testCommand,
    check: checkCommand,
    build: buildCommand,
    download: downloadCommand,
    backup: backupCommand,
    install: installCommand,
    storage: storageCommand,
  },
});
