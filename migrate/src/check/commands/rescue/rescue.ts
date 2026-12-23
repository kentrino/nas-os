import { diskSize, osDevice } from "@/lib/io";
import { checkTarget } from "@/lib/remote/preflight";
import { remote } from "@/lib/remote";
export async function checkRescue(ip: string) {
  await using $ = remote(ip);
  await checkTarget($, osDevice(), diskSize);
}
