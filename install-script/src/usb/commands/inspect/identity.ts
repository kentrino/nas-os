import { getContext } from "hacksh";
import { inspectStep } from "./log";
import { ensure } from "@/lib/io";

type Entry = {
  IORegistryEntryChildren?: Entry[];
  IOObjectClass?: string;
  IORegistryEntryID?: number;
  "USB Serial Number"?: string;
  "BSD Name"?: string;
};

export function usbIdentity(id: string, roots: Entry[], expected?: string) {
  // ioreg can include the same device both under its hub and as a root.
  const devices = new Map<number, Entry>();
  function visit(entry: Entry) {
    if (entry.IOObjectClass === "IOUSBHostDevice" && entry.IORegistryEntryID) {
      devices.set(entry.IORegistryEntryID, entry);
    }
    entry.IORegistryEntryChildren?.forEach(visit);
  }
  roots.forEach(visit);
  function owns(entry: Entry): boolean {
    return (
      entry["BSD Name"] === id ||
      !!entry.IORegistryEntryChildren?.some(
        (child) => child.IOObjectClass !== "IOUSBHostDevice" && owns(child),
      )
    );
  }
  const all = [...devices.values()];
  const matches = all.filter(owns);
  const serial = matches[0]?.["USB Serial Number"];
  ensure(
    matches.length === 1 &&
      typeof serial === "string" &&
      /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(serial) &&
      all.filter((device) => device["USB Serial Number"] === serial).length === 1,
    "Missing or ambiguous USB serial number",
  );
  const deviceId = "usb-" + serial;
  ensure(expected === undefined || deviceId === expected, "USB device ID mismatch");
  return { deviceId, connection: matches[0].IORegistryEntryID };
}

export async function identity(id: string, expected?: string) {
  const { exec } = getContext();
  const { stdout: xml } = await inspectStep("USB 機器情報の取得 (ioreg)", () =>
    exec("/usr/sbin/ioreg", ["-arl", "-c", "IOUSBHostDevice"], { display: false }),
  );
  // USB trees can contain megabytes of binary data. plutil cannot encode
  // data as JSON, and identity only uses strings and registry entry IDs.
  const input = await inspectStep(`バイナリの除外 (${Buffer.byteLength(xml)} bytes)`, () =>
    xml.replace(/<data\s*\/>|<data>[\s\S]*?<\/data>/g, "<string></string>"),
  );
  const { stdout: json } = await inspectStep("JSON 変換 (plutil)", () =>
    exec("/usr/bin/plutil", ["-convert", "json", "-o", "-", "-"], { input, display: false }),
  );
  return inspectStep("USB デバイス ID の照合", () => usbIdentity(id, JSON.parse(json), expected));
}
