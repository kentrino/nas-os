import type { Exec } from "hacksh";
import { remote } from "@/lib/remote";
export async function checkRescue(exec: Exec, ip: string) {
  await using $ = remote(exec, ip);
  await $({ task: "check" });
}
