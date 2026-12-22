import { remote } from "@/lib/remote";
export function checkRescue(ip: string) {
  using $ = remote(ip);
  $({ task: "check" });
}
