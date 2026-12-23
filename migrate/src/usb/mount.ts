import { z } from "zod";

export const backup = z
  .string()
  .regex(/^nvme-\d{8}T\d{6}Z$/)
  .meta({ title: "BACKUP_NAME" });
