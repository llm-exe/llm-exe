import { readFileSync, realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";

/**
 * The version in the package.json two folders above the running script
 * (dist/cli/cli.js). npm runs the command through a link in node_modules/.bin,
 * so the link is followed first: otherwise this finds the project's own
 * package.json.
 */
export function readVersion(scriptPath: string | undefined): string {
  if (!scriptPath) return "unknown";
  try {
    const packageFile = resolve(
      dirname(realpathSync(scriptPath)),
      "../../package.json"
    );
    const { version } = JSON.parse(readFileSync(packageFile, "utf8")) as {
      version?: string;
    };
    return version ?? "unknown";
  } catch {
    return "unknown";
  }
}
