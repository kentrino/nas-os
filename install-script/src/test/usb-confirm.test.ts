import { test, expect } from "vite-plus/test";
import { confirmUsbErase } from "@/usb/media";

test("USB erase requires the exact phrase for the selected serial", async () => {
  const id = "usb-FIXTURE";
  const phrase = "ERASE PLEIADES " + id;
  for (const answer of ["", "E", "\x1b[<65;77;62M", phrase + " ", "ERASE PLEIADES usb-OTHER"]) {
    await expect(confirmUsbErase({ text: async () => answer }, id)).rejects.toThrow("確認文");
  }
  await confirmUsbErase(
    {
      text: async ({ message }) => {
        expect(message).toContain(phrase);
        return phrase;
      },
    },
    id,
  );
  await expect(
    confirmUsbErase(
      {
        text: async () => {
          throw new Error("Cancelled");
        },
      },
      id,
    ),
  ).rejects.toThrow("Cancelled");
});

test("diskutil reserves exactly two unformatted slices on a whole disk", async () => {
  const { partitionArgs } = await import("@/usb/media");
  expect(() => partitionArgs("disk4s2")).toThrow();
  expect(partitionArgs("disk42")).toEqual([
    "partitionDisk",
    "-noEFI",
    "/dev/disk42",
    "GPT",
    "%C12A7328-F81F-11D2-BA4B-00A0C93EC93B%",
    "%noformat%",
    "8589934592B",
    "%0FC63DAF-8483-4772-8E79-3D69D8477DE4%",
    "%noformat%",
    "R",
  ]);
});

test("USB resume requires explicit selection and excludes erase", async () => {
  const { parseArgs, runCommand } = await import("hacksh");
  const { main } = await import("@/cli");
  const prepare = main.subCommands!.usb.subCommands!.prepare;
  const id = "usb-FIXTURE";
  expect(
    (await parseArgs(prepare, [id], { env: { MARS_USB_PREPARE_RESUME: "true" } })).args.resume,
  ).toBe(false);
  expect((await parseArgs(prepare, [id, "--resume"])).args).toMatchObject({
    resume: true,
    erase: false,
  });
  await expect(
    runCommand(main, ["usb", "prepare", id, "--resume", "--erase"], {
      exec: async () => {
        throw new Error("Unexpected command");
      },
    }),
  ).rejects.toThrow("--resume and --erase cannot be combined");
});
