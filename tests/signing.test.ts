// The logic of Windows signing with replaced tools. Real signatures are checked in the Installers workflow.
import { deflateRawSync } from "node:zlib";
import { expect, test, vi } from "vitest";
import { type Signature, signFile, signtoolArguments, windowsSigning } from "../apps/desktop/windows-sign.ts";
import { problems, shippedPrograms, unzip } from "../scripts/check-signatures.ts";

const SETTINGS = {
  PULSE_SIGNTOOL: "signtool.exe",
  PULSE_SIGN_ARGUMENTS: '/v /dlib "C:\\Program Files\\sign.dll"',
  PULSE_TIMESTAMP_URL: "http://timestamp.example",
};
const GOOD: Signature = { status: "Valid", type: "Authenticode", timestamped: true };
const UNSIGNED: Signature = { status: "NotSigned", type: "None", timestamped: false };

function zip(files: Record<string, Buffer>): Buffer {
  const locals: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [name, data] of Object.entries(files)) {
    const packed = deflateRawSync(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, Buffer.from(name), packed);
    directory.push(central, Buffer.from(name));
    offset += local.length + name.length + packed.length;
  }
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(directory.length / 2, 10);
  end.writeUInt32LE(Buffer.concat(directory).length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...directory, end]);
}

function program(): Buffer {
  const data = Buffer.alloc(128);
  data.write("MZ");
  data.writeUInt32LE(64, 0x3c);
  data.write("PE\0\0", 64, "latin1");
  return data;
}

test("a release build without signing settings stops, a local one warns", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  expect(() => windowsSigning({ PULSE_RELEASE: "1" }, "win32")).toThrow("PULSE_SIGNTOOL, PULSE_SIGN_ARGUMENTS");
  expect(() => windowsSigning({ PULSE_SIGNTOOL: "signtool.exe" }, "win32")).toThrow("Missing: PULSE_SIGN_ARGUMENTS");
  expect(warn).not.toHaveBeenCalled();
  expect(windowsSigning({}, "win32")).toBeUndefined();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("UNSIGNED BUILD"));
  expect(windowsSigning({ PULSE_RELEASE: "1" }, "linux")).toBeUndefined();
  expect(windowsSigning(SETTINGS, "win32")?.hookModulePath).toMatch(/windows-sign\.ts$/);
  warn.mockRestore();
});

test("signtool gets SHA-256, a timestamp server and quoted paths in one piece", () => {
  expect(signtoolArguments(SETTINGS, "a b.exe").join("|")).toBe(
    "sign|/fd|SHA256|/tr|http://timestamp.example|/td|SHA256|/v|/dlib|C:\\Program Files\\sign.dll|a b.exe",
  );
});

test("valid signatures are kept, failures are repeated and then reported", async () => {
  const run = vi.fn<(file: string) => string | null>(() => null);
  await signFile("x.dll", { read: () => [GOOD], run, pauseMs: 0 });
  expect(run).not.toHaveBeenCalled();

  run.mockReturnValueOnce("server busy");
  await signFile("x.dll", { read: () => [UNSIGNED], run, pauseMs: 0 });
  expect(run).toHaveBeenCalledTimes(2);

  run.mockReturnValue("no certificate");
  await expect(signFile("x.dll", { read: () => [UNSIGNED], run, pauseMs: 0 })).rejects.toThrow("no certificate");
  expect(run).toHaveBeenCalledTimes(5);
});

test("the check covers the setup and all program files in its package", () => {
  const nupkg = zip({ "lib/pulse.exe": program(), "lib/addon.node": program(), "lib/readme.dll": Buffer.from("text") });
  const setup = Buffer.concat([program(), zip({ "Update.exe": program(), "p.nupkg": nupkg }), Buffer.alloc(9)]);
  const programs = shippedPrograms("setup.exe", setup);
  expect(programs.map((entry) => entry.name)).toEqual(["setup.exe", "Update.exe", "lib/pulse.exe", "lib/addon.node"]);
  const answers = [GOOD, UNSIGNED, { ...GOOD, timestamped: false }, { ...GOOD, type: "Catalog" }];
  expect(problems(programs, () => answers)).toEqual([
    "Update.exe: NotSigned, None",
    "lib/pulse.exe: no timestamp",
    "lib/addon.node: Valid, Catalog",
  ]);
  expect(problems(programs, () => programs.map(() => GOOD))).toEqual([]);
  expect(() => shippedPrograms("setup.exe", zip({ "Update.exe": program() }))).toThrow("found 0");
  expect(() => unzip(program())).toThrow("No archive");
});
