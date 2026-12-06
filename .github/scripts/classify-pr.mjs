// Decides whether a pull request is docs-only or tests-only, and small enough
// to auto-merge once llm-exe-review-bot has approved it.
//
// Input: the array GitHub's "list pull request files" API returns
// (filename, status, changes, patch, previous_filename).
// Output: { scope, lines, files, labels, eligible, reasons }.
//
// .github/workflows/auto-merge-docs-tests.yml runs this from development, so a
// pull request can't change the rules it is judged by. Anything this file
// can't positively place in scope is "code" and needs a person.

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const LIMITS = { docsLines: 300, testsLines: 600, files: 30 };

// Agent run logs ride along with most bot PRs; they never decide the scope
// and don't count toward the size caps.
const IGNORED = [/^scripts\/agents\/logs\/[^/]+\/[^/]+\.md$/];

const TEST_FILE = /^(?:src|examples)\/.+\.test\.ts$/;

// docs/.vitepress/** is left out on purpose: it is code that runs at docs
// build. So are CLAUDE.md, AGENTS.md and agent prompts, which steer the agents.
const DOCS_FILES = [
  /^docs\/(?!\.vitepress\/).+\.md$/,
  /^docs\/public\/[^/]+\.(?:txt|md)$/,
  /^readme\.md$/i,
];

// Hosts a docs change may link to without a person looking. Subdomains of
// each are allowed too. A link anywhere else holds the PR for a human.
export const ALLOWED_LINK_HOSTS = [
  "llm-exe.com",
  "github.com",
  "githubusercontent.com",
  "npmjs.com",
  "nodejs.org",
  "typescriptlang.org",
  "developer.mozilla.org",
  "json-schema.org",
  "spec.commonmark.org",
  "handlebarsjs.com",
  "openai.com",
  "anthropic.com",
  "claude.com",
  "ai.google.dev",
  "cloud.google.com",
  "x.ai",
  "deepseek.com",
  "ollama.com",
  "amazon.com",
  "localhost",
  "127.0.0.1",
];

// Focused or skipped tests would quietly stop other tests from running.
const FOCUSED_OR_SKIPPED = /\b(?:it|test|describe)\.(?:only|skip)\b|\bx(?:it|test|describe)\s*\(/;
const TEST_CASE = /^\s*(?:it|test)(?:\.(?:each|failing|concurrent))?\s*[(`]/;

// VitePress renders Markdown through Vue, so these run in readers' browsers.
const ACTIVE_HTML = /<\s*(?:script|iframe|object|embed)\b|javascript:/i;

const URL_HOST = /\bhttps?:\/\/([^\s/?#)\]>"'`<]+)/gi;

function matchesAny(patterns, path) {
  return patterns.some((pattern) => pattern.test(path));
}

function kindOf(path) {
  if (matchesAny(IGNORED, path)) return "ignored";
  if (TEST_FILE.test(path)) return "tests";
  if (matchesAny(DOCS_FILES, path)) return "docs";
  return "code";
}

function changedLines(patch, sign) {
  return patch
    .split("\n")
    .filter((line) => line.startsWith(sign))
    .map((line) => line.slice(1));
}

function hostAllowed(rawHost) {
  const host = rawHost.toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  return ALLOWED_LINK_HOSTS.some(
    (allowed) => host === allowed || host.endsWith(`.${allowed}`),
  );
}

function sizeLabel(lines) {
  if (lines <= 50) return "size:S";
  if (lines <= 200) return "size:M";
  if (lines <= 600) return "size:L";
  return "size:XL";
}

export function classifyPullRequest(files, limits = LIMITS) {
  const reasons = [];
  const kinds = new Set();
  let docsLines = 0;
  let testsLines = 0;
  let lines = 0;
  let counted = 0;
  let addedTestCases = 0;
  let removedTestCases = 0;

  for (const file of files) {
    const kind = kindOf(file.filename);
    // A rename out of source into a test or docs path still changes source.
    const previousKind = file.previous_filename
      ? kindOf(file.previous_filename)
      : kind;
    if (kind === "ignored" && previousKind === "ignored") continue;

    counted += 1;
    lines += file.changes;
    if (kind !== previousKind) {
      kinds.add("code");
      continue;
    }
    kinds.add(kind);
    if (kind === "code") continue;

    if (kind === "docs") docsLines += file.changes;
    if (kind === "tests") testsLines += file.changes;

    if (typeof file.patch !== "string") {
      if (file.changes > 0) {
        reasons.push(`${file.filename}: GitHub sent no diff to inspect`);
      }
      continue;
    }

    const added = changedLines(file.patch, "+");
    if (kind === "tests") {
      if (added.some((line) => FOCUSED_OR_SKIPPED.test(line))) {
        reasons.push(`${file.filename}: adds .only or .skip`);
      }
      addedTestCases += added.filter((line) => TEST_CASE.test(line)).length;
      removedTestCases += changedLines(file.patch, "-").filter((line) =>
        TEST_CASE.test(line),
      ).length;
    }
    if (kind === "docs") {
      if (added.some((line) => ACTIVE_HTML.test(line))) {
        reasons.push(`${file.filename}: adds a script, iframe or javascript: link`);
      }
      const hosts = new Set(
        added.flatMap((line) => [...line.matchAll(URL_HOST)].map((m) => m[1])),
      );
      for (const host of hosts) {
        if (!hostAllowed(host)) {
          reasons.push(`${file.filename}: links to ${host}, which is not on the allowlist`);
        }
      }
    }
  }

  const scope = kinds.has("code")
    ? "code"
    : kinds.has("docs") && kinds.has("tests")
      ? "docs+tests"
      : kinds.has("docs")
        ? "docs"
        : kinds.has("tests")
          ? "tests"
          : "none";

  if (scope === "code") reasons.unshift("changes files outside docs and tests");
  if (scope === "none") reasons.unshift("changes no docs or test files");
  if (removedTestCases > addedTestCases) {
    reasons.push(
      `removes more test cases than it adds (${removedTestCases} removed, ${addedTestCases} added)`,
    );
  }
  if (docsLines > limits.docsLines) {
    reasons.push(`${docsLines} docs lines changed, over the ${limits.docsLines} cap`);
  }
  if (testsLines > limits.testsLines) {
    reasons.push(`${testsLines} test lines changed, over the ${limits.testsLines} cap`);
  }
  if (counted > limits.files) {
    reasons.push(`${counted} files changed, over the ${limits.files} cap`);
  }

  const labels = [];
  if (scope === "code") labels.push("scope:code");
  if (scope === "docs" || scope === "docs+tests") labels.push("scope:docs");
  if (scope === "tests" || scope === "docs+tests") labels.push("scope:tests");
  labels.push(sizeLabel(lines));

  return {
    scope,
    lines,
    files: counted,
    labels,
    eligible: reasons.length === 0,
    reasons,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = JSON.parse(readFileSync(0, "utf8"));
  if (!Array.isArray(files)) {
    throw new Error("Expected the pull request files array on stdin.");
  }
  process.stdout.write(`${JSON.stringify(classifyPullRequest(files))}\n`);
}
