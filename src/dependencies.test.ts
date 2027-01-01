import { readdirSync, readFileSync } from "fs";
import { builtinModules } from "module";
import { join, relative } from "path";
import { preProcessFile } from "typescript";

const root = join(__dirname, "..");

const { dependencies } = JSON.parse(
  readFileSync(join(root, "package.json"), "utf8"),
) as { dependencies: Record<string, string> };

function listShippedFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return listShippedFiles(path);
    return /\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name)
      ? [path]
      : [];
  });
}

function getPackageName(specifier: string): string {
  const [scopeOrName, name] = specifier.split("/");
  return specifier.startsWith("@") ? `${scopeOrName}/${name}` : scopeOrName;
}

function isPackage(specifier: string): boolean {
  const isLocal = specifier.startsWith(".") || specifier.startsWith("@/");
  const isBuiltin =
    specifier.startsWith("node:") || builtinModules.includes(specifier);
  return !isLocal && !isBuiltin;
}

/**
 * A package that is imported but not declared still resolves while another
 * dependency happens to install it, so the rest of the suite can't notice.
 */
describe("package.json dependencies", () => {
  const imports = listShippedFiles(join(root, "src")).flatMap((file) =>
    preProcessFile(readFileSync(file, "utf8"))
      .importedFiles.map(({ fileName }) => fileName)
      .filter(isPackage)
      .map((specifier) => ({
        file: relative(root, file),
        name: getPackageName(specifier),
      })),
  );

  it("finds the packages src imports", () => {
    expect(imports.map(({ name }) => name)).toContain("handlebars");
  });

  it("declares every package src imports", () => {
    expect(imports.filter(({ name }) => !(name in dependencies))).toEqual([]);
  });
});
