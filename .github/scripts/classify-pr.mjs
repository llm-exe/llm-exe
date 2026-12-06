// Decides whether a pull request is docs-only or tests-only, and small enough
// to auto-merge once llm-exe-review-bot has approved it.
//
// Input: the array GitHub's "list pull request files" API returns
// (filename, status, changes, patch, previous_filename), plus `content`, the
// whole new text, on each Markdown file.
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
// Of the static files in docs/public, only the llms text files qualify.
const DOCS_FILES = [
  /^docs\/(?!\.vitepress\/).+\.md$/,
  /^docs\/public\/llms[^/]*\.txt$/,
  /^readme\.md$/i,
];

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

// Focused or skipped tests would quietly stop other tests from running.
const FOCUSED_OR_SKIPPED = /\b(?:it|test|describe)\.(?:only|skip)\b|\bx(?:it|test|describe)\s*\(/;
const TEST_CASE = /^\s*(?:it|test)(?:\.(?:each|failing|concurrent))?\s*[(`]/;

// VitePress compiles docs Markdown into a Vue template, with raw HTML and
// {key=value} attributes switched on, and it reads front matter at build time.
// So one Markdown line can run code in a reader's browser, or in the docs build,
// which holds deploy credentials. This list is a best-effort tripwire for the
// tricks we know, not a sanitizer: the review bot is still what judges docs
// content. Every added line is checked, code blocks included, because a false
// alarm only means a person merges it. Rules marked SPANS_LINES also run on a
// file's added lines joined together, since HTML lets an attribute's = sit on
// the next line. ({key=value} blocks can't span lines, and joining them would
// flag ordinary code samples.)
const SPANS_LINES = true;
const ACTIVE_MARKDOWN = [
  [/\{\{/, "a {{ }} expression, which Vue runs even inside inline code"],
  // A <name right after a word is usually a generic (Promise<string>), unless
  // an attribute follows the name, which no generic has. Without attributes
  // such a tag can't run anything. <!, <? and </ never start a generic, and
  // VitePress expands <!--@include: --> anywhere in the source.
  [/<[!?/]|(?:^|[^\w$])<(?!https?:\/\/)[a-z]|<[a-z][\w-]*\s+[\w:@.#-]+\s*=/i, "raw HTML or a Vue component", SPANS_LINES],
  [/(?:^|[^\w$.-])on[a-z]+\s*=/i, "an inline event handler", SPANS_LINES],
  // HTML takes an attribute right after a quoted value or a /, no space needed.
  [/(?:^|[\s"'/])(?:v-[a-z][\w:.-]*|[:@#][a-z][\w:.-]*)\s*=/i, "a Vue directive", SPANS_LINES],
  [/\{[^{}]*=[^{}]*\}/, "a {key=value} attribute block"],
  [/(?<![\w`~])(?:java|vb|live)script\s*:/i, "a script URL"],
  [/\bdata:(?=\S)(?!image\/(?:png|jpe?g|gif|webp)[;,])/i, "a data: URL"],
  [/^-{3}[ \t]*[a-z]/i, "a front matter language, which runs code at docs build"],
  [/^\s*["']?head["']?\s*:/, "a head: front matter key, which adds tags to the page"],
  [/^\s*<<</, "a snippet import, which reads files at docs build"],
  // markdown-it decodes these inside link targets: https&#58;//evil.io works.
  [/&#|&[a-z][a-z0-9]*;/i, "an HTML character reference, which can hide a link"],
  // YAML and JS strings decode these, so "\x3cimg" is an <img> tag.
  [/\\(?:x[0-9a-f]{2}|u[0-9a-f]{4}|U[0-9a-f]{8})/i, "an escaped character, which front matter decodes into HTML or a link"],
];

// Front matter is YAML that the default theme renders partly with v-html (the
// home page hero and features) and that gray-matter evals when it opens with
// ---js. Escapes hide HTML from any line check, so a change inside it needs a
// person. Finding it takes the whole new file, which the workflow passes in as
// `content`.
function frontMatterLastLine(content) {
  const lines = content.replace(/^\uFEFF/, "").split("\n");
  if (!lines[0].startsWith("---")) return 0;
  const closing = lines.findIndex((line, index) => index > 0 && line.startsWith("---"));
  return closing === -1 ? lines.length : closing + 1;
}

// Whether the patch adds or removes a line inside the new file's front matter
// (lines 1 to lastLine), or removes the --- that opened the old file's front
// matter, which the new file alone can't show.
function changesFrontMatter(patch, lastLine) {
  let oldLine = 0;
  let newLine = 0;
  for (const line of patch.split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
    } else if (line.startsWith("-")) {
      if (lastLine > 0 && newLine <= lastLine) return true;
      if (oldLine === 1 && line.startsWith("----")) return true;
      oldLine += 1;
    } else if (line.startsWith("+")) {
      if (lastLine > 0 && newLine <= lastLine) return true;
      newLine += 1;
    } else if (line.startsWith(" ")) {
      oldLine += 1;
      newLine += 1;
    }
  }
  return false;
}

// markdown-it also drops backslash escapes from link targets, so
// [x](https\://evil.io) links to evil.io. Links are checked both ways.
const MARKDOWN_ESCAPE = /\\([!-/:-@[-`{-~])/g;

// Browsers accept a lot after http(s): backslashes, user@host, encoded
// characters. Only a plain host that this file can read is allowed.
const HTTP_SCHEME = /\bhttps?:/gi;
const PLAIN_AUTHORITY = /^\/\/([a-z0-9.-]+)(?::\d+)?(?=[/?#)\]>"'`\s,;!*]|$)/i;
// A link that starts with // takes the docs site's https.
const PROTOCOL_RELATIVE = /(?:^|[(<"'=:])\s*\/\/(?=[^\s/])/g;
const OTHER_SCHEME_URL = /\b(?!https?:)([a-z][a-z0-9+.-]*):\/\//gi;

// Markdown link and image targets. Browsers and VitePress rewrite these in too
// many ways to spot the bad ones (\ and %5C act as /, extra slashes collapse,
// VitePress decodes some escapes), so each target must look plainly safe
// instead: an http(s) URL, which linkProblems vets, or a relative path of
// ordinary characters that doesn't start with //. The \s* lets a target sit on
// the line after its ]( or ]:, which Markdown allows, so this runs on a file's
// added lines joined together.
const LINK_TARGET = /\]\(\s*(<[^>\n]*>|[^\s)]*)|^ {0,3}\[[^\]\n]+\]:\s*(<[^>\n]*>|\S+)/gm;
const PLAIN_RELATIVE_TARGET = /^(?!\/\/)[\w.~/#?=&+-]*$/;

function linkTargetProblems(text) {
  const problems = [];
  for (const match of text.matchAll(LINK_TARGET)) {
    const target = (match[1] ?? match[2]).replace(/^<(.*)>$/, "$1");
    if (!/^https?:/i.test(target) && !PLAIN_RELATIVE_TARGET.test(target)) {
      problems.push("has a link target that isn't an http(s) URL or a plain relative path");
    }
  }
  return problems;
}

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
      const problems = new Set(
        added.flatMap((line) => [
          ...linkProblems(line),
          ...linkProblems(line.replace(MARKDOWN_ESCAPE, "$1")),
        ]),
      );
      // docs/public/llms*.txt is served as plain text, so only its links matter.
      if (file.filename.toLowerCase().endsWith(".md")) {
        // Deleting a page can't add anything to the site.
        if (file.status !== "removed") {
          if (typeof file.content !== "string") {
            problems.add("came without its full text, so its front matter can't be checked");
          } else if (changesFrontMatter(file.patch, frontMatterLastLine(file.content))) {
            problems.add("changes front matter");
          }
        }
        const joined = added.join("\n");
        for (const problem of linkTargetProblems(joined)) problems.add(problem);
        for (const [pattern, what, spansLines] of ACTIVE_MARKDOWN) {
          if ((spansLines && pattern.test(joined)) || added.some((line) => pattern.test(line))) {
            problems.add(`adds ${what}`);
          }
        }
      }
      for (const problem of problems) reasons.push(`${file.filename}: ${problem}`);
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
