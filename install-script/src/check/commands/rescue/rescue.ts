import { join } from "node:path";
import { rescue } from "@/lib/io";

export function checkRescue(ip: string) {
  rescue(ip, join(import.meta.dirname, "check-target.sh"));
}
