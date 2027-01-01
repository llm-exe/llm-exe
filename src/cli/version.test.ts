import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readVersion } from "./version";

describe("readVersion", () => {
  let project: string;
  let script: string;

  beforeEach(() => {
    project = mkdtempSync(join(tmpdir(), "llm-exe-version-"));
    const installed = join(project, "node_modules", "llm-exe");
    script = join(installed, "dist", "cli", "cli.js");
    mkdirSync(join(installed, "dist", "cli"), { recursive: true });
    writeFileSync(script, "");
    writeFileSync(join(installed, "package.json"), '{"version":"3.1.0"}');
    writeFileSync(join(project, "package.json"), '{"version":"7.7.7"}');
  });

  afterEach(() => rmSync(project, { recursive: true, force: true }));

  it("reads the version next to the script", () => {
    expect(readVersion(script)).toBe("3.1.0");
  });

  it("reads llm-exe's version, not the project's, through the link npm makes", () => {
    const bin = join(project, "node_modules", ".bin");
    mkdirSync(bin);
    symlinkSync(join("..", "llm-exe", "dist", "cli", "cli.js"), join(bin, "llm-exe"));
    expect(readVersion(join(bin, "llm-exe"))).toBe("3.1.0");
  });

  it.each([undefined, "/no/such/script.js"])(
    "says unknown when the script is %s",
    (path) => expect(readVersion(path)).toBe("unknown")
  );

  it("says unknown when package.json has no version", () => {
    writeFileSync(
      join(project, "node_modules", "llm-exe", "package.json"),
      "{}"
    );
    expect(readVersion(script)).toBe("unknown");
  });
});
