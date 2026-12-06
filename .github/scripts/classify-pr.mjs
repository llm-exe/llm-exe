// Labels a pull request by scope and size, and decides whether it only
// changes src/ tests and is small enough to auto-merge once
// llm-exe-review-bot has approved it.
//
// Input: the array GitHub's "list pull request files" API returns
// (filename, status, changes, patch, previous_filename).
// Output: { scope, lines, files, labels, eligible, reasons }.
//
// .github/workflows/auto-merge-tests.yml runs this from development, so a
// pull request can't change the rules it is judged by. Anything this file
// can't positively place in scope is "code" and needs a person.

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const LIMITS = { testsLines: 600, files: 30 };

// Agent run logs ride along with most bot PRs and don't count toward the
// scope or the caps. They aren't inert, though: build_prior_context in
// scripts/agents/config.sh pastes each agent's newest logs into its next
// prompt. So only a new log, named the way clock_in names it and not dated in
// the future (where it would stay "newest" for good), rides along. Editing,
// deleting or renaming a log counts as code. What a log says is the review's
// call.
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

// Docs get scope:docs but always need a person. VitePress treats a page much
// like code: it compiles it into a Vue template, evals ---js front matter, and
// pulls files into the page at build (<<<, @include, ?raw image imports) in a
// job that holds deploy credentials, and line rules kept missing new ways in.
// The readme ships to npm and GitHub, and the llms text files are rebuilt from
// the pages on every docs deploy, so a hand edit to them never ships anyway.
// docs/.vitepress/** isn't docs at all: it's code that runs at docs build, like
// CLAUDE.md, AGENTS.md and the agent prompts, which steer the agents.
const DOCS_FILES = [
  /^docs\/(?!\.vitepress\/).+\.md$/,
  /^docs\/public\/llms[^/]*\.txt$/,
  /^readme\.md$/i,
];

// Focused or skipped tests quietly stop other tests from running, and .todo
// adds a case that never runs. Valid JS can sit between it and .only (it?.only,
// (it).only, a comment), so this flags the .only, .skip or .todo token itself,
// dotted or bracketed, wherever it appears. Also Jest's f and x aliases (fit,
// xdescribe.each) and computed access on the test globals (it[name]). It runs
// on a file's added lines joined, so a split across lines is caught too.
// .failing is left alone: the repo uses it on purpose to pin known bugs.
const FOCUSED_OR_SKIPPED =
  /(?:\.|\[\s*["'`])\s*(?:only|skip|todo)\b|\b(?:it|test|describe)\s*(?:\?\.\s*)?\[|\b[fx](?:it|test|describe)\b\s*[.(]/;
// One test case: it(...), test.each(...)(...), test.concurrent.each(...) and so on.
const TEST_CASE = /^\s*(?:it|test)(?:\s*\.\s*\w+)*\s*[(`]/;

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

function sizeLabel(lines) {
  if (lines <= 50) return "size:S";
  if (lines <= 200) return "size:M";
  if (lines <= 600) return "size:L";
  return "size:XL";
}

export function classifyPullRequest(files, limits = LIMITS, now = new Date()) {
  const reasons = [];
  const kinds = new Set();
  let testsLines = 0;
  let lines = 0;
  let counted = 0;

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

    if (kind === "docs") {
      reasons.push(`${file.filename}: docs need a person`);
      continue;
    }
    testsLines += file.changes;

    if (file.status === "removed") {
      reasons.push(`${file.filename}: deletes a test file`);
      continue;
    }
    if (typeof file.patch !== "string") {
      if (file.changes > 0) {
        reasons.push(`${file.filename}: GitHub sent no diff to inspect`);
      }
      continue;
    }

    const added = changedLines(file.patch, "+");
    if (FOCUSED_OR_SKIPPED.test(added.join("\n"))) {
      reasons.push(`${file.filename}: adds a focused, skipped or todo test`);
    }
    // Counted per file, so cases removed here can't be offset by trivial
    // ones added somewhere else. Moving tests between files needs a person.
    const addedCases = added.filter((line) => TEST_CASE.test(line)).length;
    const removedCases = changedLines(file.patch, "-").filter((line) => TEST_CASE.test(line)).length;
    if (removedCases > addedCases) {
      reasons.push(
        `${file.filename}: removes more test cases than it adds (${removedCases} removed, ${addedCases} added)`,
      );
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
