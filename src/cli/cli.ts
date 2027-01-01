#!/usr/bin/env node
import { runCli } from "./runCli";
import { readVersion } from "./version";

function readStdin(): Promise<string> {
  return new Promise((resolveFn) => {
    if (process.stdin.isTTY) {
      resolveFn("");
      return;
    }
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (data += chunk));
    process.stdin.on("end", () => resolveFn(data));
    process.stdin.on("error", () => resolveFn(data));
  });
}

function write(stream: NodeJS.WriteStream, text: string): void {
  stream.write(text.endsWith("\n") ? text : `${text}\n`);
}

runCli(process.argv.slice(2), {
  stdout: (text) => write(process.stdout, text),
  stderr: (text) => write(process.stderr, text),
  readStdin,
  version: readVersion(process.argv[1]),
})
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    process.stderr.write(`Fatal: ${error?.message ?? String(error)}\n`);
    process.exitCode = 1;
  });