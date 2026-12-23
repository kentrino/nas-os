import { z } from "zod";

export const ip = z.ipv4().meta({ title: "RESCUE_IP" });
export const live = z.string().min(1).meta({ title: "PHASE0_DIR" });
export const image = z.string().min(1).meta({ title: "PHASE3_DIR" });
export const pair = z.object({ positionals: z.tuple([live, image]) });
