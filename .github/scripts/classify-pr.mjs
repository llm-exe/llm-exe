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

// Agent run logs ride along with most bot PRs and don't count toward the
// scope or the caps. They aren't inert, though: build_prior_context in
// scripts/agents/config.sh pastes each agent's newest logs into its next
// prompt. So only a new log, named the way clock_in names it and not dated in
// the future (where it would stay "newest" for good), rides along. Editing,
// deleting or renaming a log counts as code. What a log says is the review's
// call, like docs content.
const AGENT_LOG = /^scripts\/agents\/logs\/[a-z-]+\/(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})\.md$/;
// clock_in stamps the machine's local time, so allow a day for time zones.
const LOG_CLOCK_SLACK_MS = 24 * 60 * 60 * 1000;

function isNewAgentLog(file, now) {
  const match = AGENT_LOG.exec(file.filename);
  // GitHub marks renames and copies with their own status, never "added".
  if (!match || file.status !== "added") return false;
  const written = Date.parse(`${match[1]}T${match[2]}:${match[3]}:${match[4]}Z`);
  return written <= now.getTime() + LOG_CLOCK_SLACK_MS;
}

// Only src/ tests. examples/**/*.test.ts runs in publish-release.yml and
// test-package.yml with live provider and AWS keys in the environment, so a
// change there needs a person.
const TEST_FILE = /^src\/.+\.test\.ts$/;

// docs/.vitepress/** is left out on purpose: it is code that runs at docs
// build. So are CLAUDE.md, AGENTS.md and agent prompts, which steer the agents.
// Of the static files in docs/public, only the llms text files count as docs.
const DOCS_FILES = [
  /^docs\/(?!\.vitepress\/).+\.md$/,
  /^docs\/public\/llms[^/]*\.txt$/,
  /^readme\.md$/i,
];

// Docs pages and the readme get scope:docs but always need a person. VitePress
// treats a page much like code: it compiles it into a Vue template, evals ---js
// front matter, and pulls files into the page at build (<<<, @include, ?raw
// image imports) in a job that holds deploy credentials. Line rules kept
// missing new ways in, so none of them vouches for a page. The readme ships to
// npm and GitHub, so it waits for a person too. That leaves docs/public/llms*.txt,
// served as plain text, where only links are checked.
const PERSON_ONLY_DOCS = /\.md$/i;

// Hosts a docs change may link to without a person looking, subdomains
// included. This lists where we expect docs to point. It does not mean the
// content there is safe: anyone can publish on github.com,
// githubusercontent.com or npmjs.com. A link anywhere else needs a person.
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

// Focused or skipped tests quietly stop other tests from running: .only and
// .skip anywhere in a chain (it.concurrent.only), Jest's f and x aliases (fit,
// xdescribe.each), and bracket access (it["only"]). .todo adds a case that
// never runs. This runs on a file's added lines joined, so a chain split
// across lines is caught too.
const FOCUSED_OR_SKIPPED =
  /\b(?:it|test|describe)(?:\s*\.\s*\w+)*\s*(?:\.\s*(?:only|skip|todo)\b|\[)|\b[fx](?:it|test|describe)\b\s*[.(]/;
const TEST_CASE = /^\s*(?:it|test)(?:\.(?:each|failing|concurrent))?\s*[(`]/;

// Browsers accept a lot after http(s): backslashes, user@host, encoded
// characters. Only a plain host that this file can read is allowed.
const HTTP_SCHEME = /\bhttps?:/gi;
const PLAIN_AUTHORITY = /^\/\/([a-z0-9.-]+)(?::\d+)?(?=[/?#)\]>"'`\s,;!*]|$)/i;
// A link that starts with // takes the docs site's https.
const PROTOCOL_RELATIVE = /(?:^|[(<"'=:])\s*\/\/(?=[^\s/])/g;
const OTHER_SCHEME_URL = /\b(?!https?:)([a-z][a-z0-9+.-]*):\/\//gi;

function matchesAny(patterns, path) {
  return patterns.some((pattern) => pattern.test(path));
}

function kindOf(path) {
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
  const host = rawHost.toLowerCase().replace(/\.+$/, "");
  return ALLOWED_LINK_HOSTS.some(
    (allowed) => host === allowed || host.endsWith(`.${allowed}`),
  );
}

function linkProblems(line) {
  const problems = [];
  const authorityStarts = [
    ...[...line.matchAll(HTTP_SCHEME)].map((m) => m.index + m[0].length),
    ...[...line.matchAll(PROTOCOL_RELATIVE)].map((m) => m.index + m[0].length - 2),
  ];
  for (const start of authorityStarts) {
    const authority = PLAIN_AUTHORITY.exec(line.slice(start));
    if (!authority) {
      problems.push("has a URL whose host this check can't read");
    } else if (!hostAllowed(authority[1])) {
      problems.push(`links to ${authority[1].toLowerCase()}, which is not on the allowlist`);
    }
  }
  for (const match of line.matchAll(OTHER_SCHEME_URL)) {
    problems.push(`links with ${match[1].toLowerCase()}://, only http and https are allowed`);
  }
  return problems;
}

function sizeLabel(lines) {
  if (lines <= 50) return "size:S";
  if (lines <= 200) return "size:M";
  if (lines <= 600) return "size:L";
  return "size:XL";
}

export function classifyPullRequest(files, limits = LIMITS, now = new Date()) {
  const reasons = [];
  const kinds = new Set();
  let docsLines = 0;
  let testsLines = 0;
  let lines = 0;
  let counted = 0;
  let addedTestCases = 0;
  let removedTestCases = 0;

  for (const file of files) {
    if (isNewAgentLog(file, now)) continue;
    const kind = kindOf(file.filename);
    // A rename out of source into a test or docs path still changes source.
    const previousKind = file.previous_filename
      ? kindOf(file.previous_filename)
      : kind;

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
    if (kind === "docs" && PERSON_ONLY_DOCS.test(file.filename)) {
      reasons.push(`${file.filename}: docs pages need a person`);
      continue;
    }

    if (typeof file.patch !== "string") {
      if (file.changes > 0) {
        reasons.push(`${file.filename}: GitHub sent no diff to inspect`);
      }
      continue;
    }

    const added = changedLines(file.patch, "+");
    if (kind === "tests") {
      if (FOCUSED_OR_SKIPPED.test(added.join("\n"))) {
        reasons.push(`${file.filename}: adds a focused, skipped or todo test`);
      }
      addedTestCases += added.filter((line) => TEST_CASE.test(line)).length;
      removedTestCases += changedLines(file.patch, "-").filter((line) =>
        TEST_CASE.test(line),
      ).length;
    }
    if (kind === "docs") {
      for (const problem of new Set(added.flatMap(linkProblems))) {
        reasons.push(`${file.filename}: ${problem}`);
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
