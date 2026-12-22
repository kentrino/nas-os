import { join } from "node:path";
import { z } from "zod";
import { text } from "@/lib/io";

export const backup = z
  .string()
  .regex(/^nvme-\d{8}T\d{6}Z$/)
  .meta({ title: "BACKUP_NAME" });
export const mount = () => text(join(import.meta.dirname, "mount.sh"));
