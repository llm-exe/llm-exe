# llm-exe Workflow and Agent Architecture

A complete, reproducible specification of every GitHub Actions workflow, every maintenance agent, every script, every external dependency, and every data path used to operate the llm-exe repository.

This document is the single source of truth. A new engineer with no prior context should be able to rebuild the entire automation surface from this file alone.

---

## Table of Contents

1. [System Overview](#1-system-overview)
2. [Topology Diagram](#2-topology-diagram)
3. [Trigger Matrix](#3-trigger-matrix)
4. [External Dependency Catalog](#4-external-dependency-catalog)
5. [Secrets, Variables, and Identities](#5-secrets-variables-and-identities)
6. [Filesystem Reference Map](#6-filesystem-reference-map)
7. [Agent Runtime Specification](#7-agent-runtime-specification)
8. [Agent Roster (Roles, Scopes, I/O Contracts)](#8-agent-roster-roles-scopes-io-contracts)
9. [Workflow Catalog (one detailed entry per workflow)](#9-workflow-catalog)
10. [End-to-End Data Flows](#10-end-to-end-data-flows)
11. [Release Pipeline](#11-release-pipeline)
12. [Persona to Issue to PR Pipeline](#12-persona-to-issue-to-pr-pipeline)
13. [Replication Recipe](#13-replication-recipe)

---

## 1. System Overview

The repository runs three layers of automation, each with a different cadence and audience.

| Layer | Purpose | Trigger style | Audience |
|-------|---------|---------------|----------|
| Maintenance agents | Self-driving work on docs, tests, code, and provider scouting. Reviewer auto-reviews every agent PR. | Scheduled crons plus manual dispatch | Repository maintainer |
| Release pipeline | Promote work from `development` to `main`, bump versions, draft releases, publish to npm, deploy docs to AWS S3 plus CloudFront. | Pull request events, release events, manual dispatch | End users of the npm package |
| Infrastructure hygiene | Test matrix on PRs, cache cleanup on PR close, weekly email digest, bot mention responder. | PR events, release events, scheduled crons, issue comments | CI health and maintainer awareness |

There are twenty-two GitHub Actions workflow files, two reusable composite actions, one shell entry point (`scripts/maintain.sh`), one shared config library (`scripts/agents/config.sh`), nine Markdown prompt files, and a writable `scripts/agents/logs/` directory that the agents both read from and append to across runs.

---

## 2. Topology Diagram

The system is three layers fed by one set of triggers. Pick the layer you care about; the per-workflow detail lives in [section 9](#9-workflow-catalog) and in the [per-workflow deep dives](WORKFLOWS_INDEX.md).

### 2.1. Thirty-second overview

```mermaid
flowchart LR
    classDef trig fill:#0b3954,color:#fff,stroke:#000
    classDef agent fill:#1e3a8a,color:#fff,stroke:#000
    classDef rel fill:#581c87,color:#fff,stroke:#000
    classDef hyg fill:#064e3b,color:#fff,stroke:#000
    classDef ext fill:#374151,color:#fff,stroke:#000

    T["Events<br/>cron, dispatch, PR, release,<br/>issue_comment, workflow_run, push"]:::trig
    A["Agent layer<br/>8 workflows, LLM-driven"]:::agent
    R["Release pipeline<br/>6 workflows, development to npm + S3"]:::rel
    H["CI hygiene<br/>7 workflows, tests + caches + rebases + a11y"]:::hyg
    X["External services<br/>Anthropic, GitHub, npm, AWS, Microsoft Graph"]:::ext

    T --> A
    T --> R
    T --> H
    A --> X
    R --> X
    H --> X
```

### 2.2. Agent layer

```mermaid
flowchart LR
    classDef trig fill:#0b3954,color:#fff,stroke:#000
    classDef job fill:#1e3a8a,color:#fff,stroke:#000
    classDef out fill:#581c87,color:#fff,stroke:#000

    subgraph T["Triggers"]
        c[cron]:::trig
        d[dispatch]:::trig
        p["PR opened (agent/*)"]:::trig
        cm["issue_comment @bot"]:::trig
        ph[push to development]:::trig
    end

    AR[agent-run]:::job
    CR[coder-run]:::job
    PR[personas-run]:::job
    RV[agent-review-pr]:::job
    DG[agent-digest]:::job
    BR[bot-respond]:::job
    DS[docs-sync]:::job
    VT[vitals]:::job

    c --> AR
    c --> CR
    c --> PR
    c --> DG
    c --> VT
    d --> AR
    d --> CR
    d --> PR
    d --> VT
    p --> RV
    cm --> BR
    ph --> DS

    AR --> O1[bot PR or issue]:::out
    CR --> O1
    PR --> O2[issues filed by curator]:::out
    DS --> O3[doc-sync PR]:::out
    DG --> O4[weekly HTML email]:::out
    O1 --> RV
    O3 --> RV
    BR -->|re-review dispatch| RV
    RV --> O5[approve / request-changes / close]:::out
```

### 2.3. Release pipeline

```mermaid
flowchart LR
    classDef stage fill:#581c87,color:#fff,stroke:#000
    classDef hum fill:#7c2d12,color:#fff,stroke:#000

    H1[maintainer merges PR<br/>to development]:::hum
    S1["draft-main-pr<br/>updates dev to main draft"]:::stage
    H2[maintainer marks<br/>draft PR ready]:::hum
    S2["check-semantic-versioning<br/>blocks if not bumped"]:::stage
    S3["auto-merge-main-pr<br/>--admin merge to main"]:::stage
    S4["create-draft-release<br/>fresh draft, cleaned notes"]:::stage
    H3[maintainer publishes<br/>release]:::hum
    S5["publish-release<br/>npm publish"]:::stage
    S6["deploy-docs<br/>S3 + CloudFront"]:::stage

    H1 --> S1 --> H2 --> S2 --> S3 --> S4 --> H3
    H3 --> S5
    H3 --> S6
```

### 2.4. CI hygiene

```mermaid
flowchart LR
    classDef trig fill:#0b3954,color:#fff,stroke:#000
    classDef job fill:#064e3b,color:#fff,stroke:#000

    subgraph T["Triggers"]
        c[cron]:::trig
        p[PR events]:::trig
        r[release events]:::trig
        d[dispatch]:::trig
    end

    T1["tests<br/>Jest matrix Node 18-24"]:::job
    T2["test-package<br/>examples vs packed tarball"]:::job
    T3["pack-package<br/>tarball artifact"]:::job
    T4["cache-cleanup<br/>Actions cache GC"]:::job
    T5["update-prs-with-development<br/>on-demand rebase"]:::job
    T6["test-github-action<br/>smoke-test llm-exe action"]:::job
    T7["a11y-docs<br/>Pa11y scan of built VitePress docs"]:::job

    p --> T1
    p --> T3
    p --> T4
    r --> T4
    d --> T2
    d --> T1
    d --> T3
    d --> T4
    d --> T5
    d --> T6
    d --> T7
    p --> T7
```

### 2.5. Identity and runtime (shared infrastructure)

```mermaid
flowchart LR
    classDef sec fill:#7c2d12,color:#fff,stroke:#000
    classDef tok fill:#1e3a8a,color:#fff,stroke:#000
    classDef rt fill:#581c87,color:#fff,stroke:#000

    APP[APP_CLIENT_ID + APP_PRIVATE_KEY<br/>repo var + secret]:::sec
    MINT[actions/create-github-app-token@v3]:::tok
    BOT[llm-exe-bot[bot] token<br/>short-lived]:::tok
    CCA[anthropics/claude-code-action@v1<br/>vars.ANTHROPIC_OPUS_LATEST or sonnet-4-6]:::rt
    CFG[scripts/agents/config.sh<br/>shared bash helpers]:::rt
    PROMPT[scripts/agents/prompts/*.md]:::rt
    LOG[scripts/agents/logs/&lt;role&gt;/*.md<br/>run ledger, committed by task agents only]:::rt

    APP --> MINT --> BOT
    BOT --> CCA
    CCA --> CFG --> PROMPT
    CFG --> LOG
    LOG -.reads its own past.-> CCA
```

For the comprehensive node-by-node graph of every edge, see the per-workflow deep dives in [WORKFLOWS_INDEX.md](WORKFLOWS_INDEX.md). Each deep dive has its own "the whole picture" diagram with the full detail for that workflow alone.

---

## 3. Trigger Matrix

Every workflow, every event it accepts, every cron expression, and every job-level filter. Cron times are UTC; CT conversions are noted because they appear in the workflow comments.

| Workflow file | `workflow_dispatch` | Cron (UTC) | PR events | Release events | Other |
|---------------|---------------------|------------|-----------|----------------|-------|
| `agent-run.yml` | yes, with `agent` (choice) and `instructions` (string) inputs | `0 9 * * 1,4` tester, `0 10 * * 2,5` docs, `0 11 * * 1` scout | none | none | none |
| `coder-run.yml` | yes, no inputs | `0 8 * * 1,4` | none | none | none |
| `personas-run.yml` | yes, with `count` choice input (1..4) | `0 6 * * 0` Sunday full sweep | none | none | none |
| `agent-review-pr.yml` | yes, with `pr_number`, `base_ref`, `head_ref` string inputs (dispatched by `bot-respond.yml` for re-review) | none | `opened, synchronize` on `main` or `development`; job-level filter `base_ref == 'development'`; review gated to `opened` and dispatch only; on `pull_request` events, review and decide additionally require a non-fork head repo (a re-review dispatch has no fork check) | none | none |
| `agent-digest.yml` | yes, no inputs | `0 11 * * 1` Monday morning | none | none | none |
| `bot-respond.yml` | no | none | none | none | `issue_comment` `created`; filter requires `@llm-exe-bot` mention plus `OWNER`/`MEMBER`/`COLLABORATOR` association and excludes bot self-comments |
| `tests.yml` | yes, no inputs | none | `pull_request` on `main` only | none | `push` on `main` (to produce a Coveralls upload tagged for `main` so the docs-site badge renders); bypass when head branch is `bump-version-branch` |
| `test-package.yml` | yes, no inputs | none | none | none | guarded by `gregreindel` actor check on dispatch |
| `pack-package.yml` | yes, no inputs | none | `pull_request` `closed` on `development` (skips `bump-version-branch`) | none | none |
| `cache-cleanup.yml` | yes, with `branch` optional input | none | `pull_request` `closed`; job skips fork PRs (no secrets, read-only token) | `published` | none |
| `update-prs-with-development.yml` | yes, no inputs | none (cron removed) | none | none | skips draft PRs |
| `check-semantic-versioning.yml` | no | none | `pull_request` on `main` only | none | none |
| `draft-main-pr.yml` | no | none | none | `published` | `push` on `development`; runs serialized by the `release-draft-pr` concurrency group, no skip gate |
| `create-draft-release.yml` | yes, no inputs | none | `pull_request` `closed` on `main` (only when `merged == true`) | none | none |
| `auto-merge-main-pr.yml` | no | none | `pull_request` `ready_for_review` or `synchronize` on `main` | none | `workflow_run` on `Release / Check Semver` completion |
| `publish-release.yml` | yes, no inputs (requires `gregreindel` actor) | none | none | `published` (must target `main`) | none |
| `deploy-docs.yml` | yes, no inputs (must run from `development` or `main`) | none | none | `published` (must target `main`) | none |
| `docs-sync-trigger.yml` | no | none | none | none | `push` to `development` on workflow/action/script paths; dispatches `docs-sync.yml` |
| `docs-sync.yml` | yes, with `target` (string) and `full_refresh` (boolean) inputs | none | none | none | invoked by `docs-sync-trigger.yml` or manual dispatch |
| `vitals.yml` | yes, no inputs | `0 8 * * *` daily | none | none | regenerates AUTOMATION.md on development |
| `test-github-action.yml` | yes, with `provider` (choice: `openai.chat.v1`, `anthropic.chat.v1`) and `model` (string, default `gpt-4o-mini`) | none | none | none | none |
| `a11y-docs.yml` | yes, no inputs | none | `pull_request` filtered to paths `docs/**`, `.github/a11y/**`, `.github/workflows/a11y-docs.yml` | none | none |

### Concurrency groups

| Workflow | Group expression | `cancel-in-progress` |
|----------|-----------------|----------------------|
| `agent-run.yml` | `agent-${{ github.event.inputs.agent \|\| github.event.schedule }}` | false |
| `auto-merge-main-pr.yml` | `${{ github.workflow }}-${{ github.ref }}` | true |
| `check-semantic-versioning.yml` | `${{ github.workflow }}-${{ github.ref }}` | true |
| `tests.yml` | `${{ github.workflow }}-${{ github.ref }}` | true |
| `test-package.yml` | `${{ github.workflow }}-${{ github.ref }}` | true |
| `draft-main-pr.yml` | `release-draft-pr` | false |
| `docs-sync.yml` | `docs-sync` | false |
| `docs-sync-trigger.yml` | `docs-sync-trigger` | false |
| `vitals.yml` | `vitals` | true |
| all others | not set | n/a |

Concurrency on `agent-run.yml` is keyed by agent identity (not by ref), so two different agents can run side by side but a tester run cannot collide with another tester run.

`docs-sync.yml` and `docs-sync-trigger.yml` also set `queue: max`, so up to 100 runs wait in line. Every other group has GitHub's default queue: one pending run, which a newer run cancels and replaces.

---

## 4. External Dependency Catalog

Every system outside this repository that one or more workflows depend on at runtime.

| Dependency | Used by | Authentication | Purpose |
|------------|---------|----------------|---------|
| GitHub API (REST and GraphQL) | every workflow that talks to issues, PRs, releases, caches | Either the workflow-default `GITHUB_TOKEN`, an App-generated `llm-exe-bot[bot]` token, or the dedicated `llm-exe-review-bot[bot]` token | Creating PRs, listing issues, posting comments, reviewing PRs, creating releases, deleting cache entries |
| Anthropic Claude API | `agent-run`, `coder-run`, `personas-run`, `agent-review-pr`, `agent-digest`, `bot-respond`, `docs-sync` | `CLAUDE_CODE_OAUTH_TOKEN` secret passed to `anthropics/claude-code-action@v1` | Runs the agent. Model is configurable via the `vars.ANTHROPIC_OPUS_LATEST` repository variable (default: `claude-opus-4-6`) for all task agents, persona runners, curator, reviewer, bot responder, and docs-sync; `claude-sonnet-4-6` for the weekly digest. |
| `anthropics/claude-code-action@v1` Marketplace action | every agent workflow | OAuth token above plus an App-generated GitHub token | The harness that executes Claude with a constrained tool allowlist and a `--max-turns` budget. |
| `actions/create-github-app-token@v3` | every agent workflow plus the release and hygiene workflows that need write access beyond `GITHUB_TOKEN` | `APP_CLIENT_ID` (repo var) / `APP_PRIVATE_KEY`, or `LLM_EXE_REVIEW_BOT_CLIENT_ID` (repo var) / `LLM_EXE_REVIEW_BOT_PRIVATE_KEY` for reviews | Mints short-lived GitHub App installation tokens. The main bot authors work and triggers downstream workflows; the review bot posts reviews and approvals. |
| npm registry (`registry.npmjs.org`) | `publish-release.yml` | NPM token configured via `NODE_AUTH_TOKEN` env var (set by `registry-url`); both publish scripts pass `--provenance` explicitly, which requires OIDC `id-token: write` | Publishing the `llm-exe` package on every release. |
| AWS S3 | `deploy-docs.yml` | OIDC federation via `aws-actions/configure-aws-credentials@v4`, assuming role from `AWS_ROLE_DEPLOY_ARN`, region from `AWS_REGION`, bucket from `AWS_S3_BUCKET` | Stores versioned docs at `s3://<bucket>/docs/<version>-<timestamp>/`. |
| AWS CloudFront | `deploy-docs.yml` | Same OIDC federation, distribution ID from `AWS_CLOUDFRONT_DISTRIBUTION_ID` | Rotates the `OriginPath` to the new versioned folder and invalidates `/*`. |
| Microsoft Graph (`graph.microsoft.com/v1.0/users/<sender>/sendMail`) | `agent-digest.yml` | Client-credentials OAuth2 flow against `login.microsoftonline.com/<AZURE_TENANT_ID>/oauth2/v2.0/token` with `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, scope `https://graph.microsoft.com/.default` | Sends the weekly HTML digest to the marketing distribution list. |
| Provider documentation sites | `scout` agent inside `agent-run.yml` | Anonymous HTTPS | Detects new and deprecated LLM models. URLs are hard-coded in `scripts/agents/prompts/scout.md`. |
| Coveralls | `tests.yml` | `coverallsapp/github-action@v1` token resolution | Uploads coverage for the Node 24 matrix leg only. |
| `gh` CLI extension `actions/gh-actions-cache` | `cache-cleanup.yml` | Job `GITHUB_TOKEN` (`actions: write`) | Lists and deletes Actions cache entries by ref. |
| `llm-exe/github-action@v1` Marketplace action | `test-github-action.yml` | `OPENAI_API_KEY` and `ANTHROPIC_API_KEY` env vars | Runs a smoke test of the external llm-exe GitHub Action with a real LLM call. |

---

## 5. Secrets, Variables, and Identities

Three identities operate this repository, and they are not interchangeable.

| Identity | Created by | Used for | Why it matters |
|----------|-----------|----------|----------------|
| `github-actions[bot]` (the default `GITHUB_TOKEN`) | GitHub | Read operations, simple writes inside `tests.yml`, `check-semantic-versioning.yml`, `create-draft-release.yml`, `publish-release.yml`, `deploy-docs.yml` | Writes by this identity do not trigger further workflows. That is why agent workflows do not use it. |
| `llm-exe-bot[bot]` (GitHub App installation token) | `actions/create-github-app-token@v3` reading `APP_CLIENT_ID` (repo var) and `APP_PRIVATE_KEY` | Work-producing agent operations and any release-pipeline write that must trigger another workflow. Configured git author when committing from CI: `llm-exe-bot[bot]` with email `${{ vars.APP_BOT_USER_ID }}+llm-exe-bot[bot]@users.noreply.github.com`. | Writes by this identity DO trigger downstream workflows (for example, a bot PR fires `tests.yml` and `agent-review-pr.yml`). It does not approve its own PRs. |
| `llm-exe-review-bot[bot]` (GitHub App installation token) | `actions/create-github-app-token@v3` reading `LLM_EXE_REVIEW_BOT_CLIENT_ID` (repo var) and `LLM_EXE_REVIEW_BOT_PRIVATE_KEY` | `agent-review-pr.yml` only: review comments, request-changes, close decisions, and approvals. | Dedicated review identity, separate from the bot that authored the PR, so GitHub accepts approvals on `llm-exe-bot[bot]` PRs. |

### Secret inventory

Stored under repository or organization secrets:

| Secret | Where it is used |
|--------|------------------|
| `APP_PRIVATE_KEY` | App-token minting for `llm-exe-bot[bot]` in every workflow that needs the bot. |
| `LLM_EXE_REVIEW_BOT_PRIVATE_KEY` | App-token minting for `llm-exe-review-bot[bot]` in `agent-review-pr.yml`. |
| `CLAUDE_CODE_OAUTH_TOKEN` | Every agent workflow that invokes `anthropics/claude-code-action@v1`. |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY`, `DEEPSEEK_API_KEY` | `test-package.yml` and `publish-release.yml` (run-examples-tests job), scoped to the `Examples Test` environment. Also `test-github-action.yml` (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY` only). |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION` (env-scoped) | `publish-release.yml` run-examples-tests job, scoped to `Examples Test` environment. |
| `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` | `agent-digest.yml` token exchange against Microsoft identity. |
| `SMTP_USERNAME` | `agent-digest.yml` Graph mail sender. |
| `MARKETING_EMAILS` | Comma-separated recipient list for the digest. |

### Variables (not secrets)

Stored under repository or organization variables:

| Variable | Where it is used |
|----------|------------------|
| `APP_CLIENT_ID` | OAuth Client ID for `llm-exe-bot[bot]`. Passed as `client-id` to `actions/create-github-app-token@v3` in every workflow that mints a main bot token. |
| `APP_BOT_USER_ID` | Numeric GitHub user ID for `llm-exe-bot[bot]` (265913398). Used as the prefix in `git config user.email` so bot commits get proper noreply attribution. |
| `LLM_EXE_REVIEW_BOT_CLIENT_ID` | OAuth Client ID for `llm-exe-review-bot[bot]`. Passed as `client-id` to `actions/create-github-app-token@v3` in `agent-review-pr.yml`. |
| `ANTHROPIC_OPUS_LATEST` | Every agent workflow that invokes `claude-code-action@v1` (except `agent-digest.yml` which uses sonnet). Falls back to `claude-opus-4-6` if unset. Allows upgrading all agents to a newer Opus model by changing one variable. |
| `AWS_ROLE_DEPLOY_ARN`, `AWS_REGION`, `AWS_S3_BUCKET`, `AWS_CLOUDFRONT_DISTRIBUTION_ID` | `deploy-docs.yml` |

### Permission expectations of the GitHub App

Minimum scopes required by `llm-exe-bot[bot]`:

- contents: write
- issues: write
- pull-requests: write
- actions: write (to dispatch workflows, for example `docs-sync-trigger.yml` starting `docs-sync.yml`)
- id-token: write
- workflows: write (only if any agent edits files under `.github/workflows/`; this is generally avoided)
- metadata: read

Minimum scopes required by `llm-exe-review-bot[bot]`:

- contents: read
- issues: write
- pull-requests: write
- metadata: read

---

## 6. Filesystem Reference Map

The minimal tree, annotated with why each path exists. A replica must reproduce this structure exactly because the agent runtime uses literal path conventions.

```
.
├── .github/
│   ├── actions/
│   │   ├── cache/action.yml              composite action: caches node_modules keyed on matrix.node-version plus hashFiles('**/package.json'); ~/.npm is handled by actions/setup-node@v6 with cache: npm
│   │   └── setup-node/action.yml         composite action: actions/setup-node@v6 pinned to 24.x with cache: npm and registry-url https://registry.npmjs.org
│   ├── workflows/
│   │   ├── agent-run.yml                 task agents (docs, tester, coder, scout) on cron plus dispatch
│   │   ├── coder-run.yml                 fans the coder out across up to 5 unclaimed issues in a matrix
│   │   ├── personas-run.yml              persona agents plus curator (Sunday full sweep, dispatch picks count)
│   │   ├── agent-review-pr.yml           tests + reviewer agent + decide job; fires on opened/synchronize PRs to development
│   │   ├── agent-digest.yml              weekly HTML email digest via Microsoft Graph
│   │   ├── bot-respond.yml               replies when a maintainer mentions @llm-exe-bot in a comment
│   │   ├── tests.yml                     jest matrix on Node 18, 20, 22, 24 plus coverage on 24
│   │   ├── test-package.yml              examples/ run against a packed tarball using real provider keys
│   │   ├── pack-package.yml              build plus npm pack on PR close to development; uploads tarball artifact
│   │   ├── cache-cleanup.yml             deletes Actions caches scoped to PR ref, branch ref, tag ref
│   │   ├── update-prs-with-development.yml dispatch-only rebase of every non-draft open PR against development
│   │   ├── check-semantic-versioning.yml  blocks PRs to main whose package.json version is not greater than latest v* tag
│   │   ├── draft-main-pr.yml             on push to development or on release published: bumps patch if package.json is behind, creates or updates a draft PR from development to main
│   │   ├── create-draft-release.yml      on PR merged to main: wipes existing drafts and creates a fresh draft release
│   │   ├── auto-merge-main-pr.yml        on Release / Check Semver success or PR sync: waits for checks, merges development to main with admin merge
│   │   ├── publish-release.yml           on release published from main: npm publish (stable script for no-suffix versions, --tag $CHANNEL for any -beta.X / -rc.X / -alpha.X pre-release; refuses pre-releases with no alphabetic channel); on failure reverts release to draft and re-attaches a warning banner
│   │   ├── deploy-docs.yml               on release published from main or manual dispatch from development or main: builds VitePress docs, ships to S3 versioned folder, rotates CloudFront OriginPath, invalidates /*
│   │   ├── docs-sync-trigger.yml        detects workflow/script changes on push to development, dispatches docs-sync.yml
│   │   ├── docs-sync.yml                keeps workflow deep-dive markdown in sync with source; invoked by trigger or manual dispatch
│   │   ├── vitals.yml                   daily cron + dispatch; regenerates AUTOMATION.md on development
│   │   ├── test-github-action.yml        dispatch only: smoke-tests llm-exe/github-action@v1 with a real LLM call and assertion
│   │   └── a11y-docs.yml                 dispatch + PR (paths docs/**, .github/a11y/**, self): builds the VitePress docs site, serves on loopback, runs Pa11y CI against a committed URL list
│   └── WORKFLOW_ARCHITECTURE.md          this document
├── scripts/
│   ├── maintain.sh                       local entry point; same prompt assembly as CI but runs claude interactively
│   ├── generate-llms-txt.sh              docs helper (out of scope for automation)
│   └── agents/
│       ├── README.md                     maintainer-facing summary of agent system
│       ├── config.sh                     bash library sourced by every agent workflow; defines DEFAULT_BRANCH, DATE_STAMP, AGENT_TIMEOUT, LOG_PLACEHOLDER, color helpers, create_agent_branch, clock_in, log_has_content, clock_out, recent_logs, build_prior_context, stage_persona_log, count_persona_logs, render_curator_prompt, run_claude, check_prerequisites
│       ├── prompts/
│       │   ├── docs.md                   docs agent prompt template (uses $BRANCH and $LOG_FILE substitutions)
│       │   ├── tester.md                 tester prompt
│       │   ├── coder.md                  coder prompt
│       │   ├── scout.md                  scout prompt (no $BRANCH; scout files no PRs)
│       │   ├── curator.md                curator prompt
│       │   ├── reviewer.md               reviewer prompt (uses $PR_NUMBER and $LOG_FILE)
│       │   ├── docs-sync.md             docs-sync prompt (uses $BRANCH and $LOG_FILE)
│       │   ├── _persona.md               base template for personas (contains $PERSONA marker)
│       │   └── personas/
│       │       ├── beginner.md           personality block, replaces $PERSONA in _persona.md
│       │       ├── harsh-critic.md
│       │       ├── speed-runner.md
│       │       └── enterprise.md
│       └── logs/
│           ├── coder/                    one Markdown ledger per run; filename pattern YYYY-MM-DDThh-mm-ss.md
│           ├── curator/
│           ├── docs/
│           ├── tester/
│           ├── reviewer/
│           └── personas/
│               ├── beginner/
│               ├── harsh-critic/
│               ├── speed-runner/
│               └── enterprise/
├── src/                                  library source (out of scope here; see CLAUDE.md)
├── docs/                                 VitePress source; built and shipped by deploy-docs.yml
├── examples/                             used only by test-package.yml against the packed tarball
└── package.json                          version is the input to the release pipeline; jq reads .version everywhere
```

Filename conventions, enforced by `scripts/agents/config.sh`:

- Branches: `agent/<role>/<YYYY-MM-DD>[-<suffix>]`. The optional suffix is currently used only by the coder, which appends `-issue-<N>`.
- Log files: `scripts/agents/logs/<role>/<YYYY-MM-DDThh-mm-ss>.md` (UTC, generated by `date +%Y-%m-%dT%H-%M-%S`).
- Persona logs: `scripts/agents/logs/personas/<persona>/...` from `maintain.sh`, which calls `clock_in "personas/$persona" "n/a"`. In CI, `personas-run.yml` calls `clock_in "personas/$agent" "$branch"`, so CI logs land in the same `scripts/agents/logs/personas/<persona>/...` layout (#841). `create_agent_branch` still takes the bare persona name, so branches are unchanged.

Task agents commit their log files with their PRs. This is intentional: each one reads the last three logs in its directory before starting work so it has continuity across runs. Persona and curator logs from `personas-run.yml` are the exception: no step commits them, and that workflow passes no prior-run context. Both leave the run as artifacts instead (`persona-log-<persona>-<run_id>` for 7 days, `curator-log-<run_id>` for 90).

---

## 7. Agent Runtime Specification

This is the contract every agent workflow follows. Reproducing this exactly is the most important part of the replica.

### 7.1. Lifecycle (one job)

```mermaid
sequenceDiagram
    autonumber
    participant Cron as Cron or Dispatch
    participant Runner as ubuntu-latest runner
    participant App as create-github-app-token
    participant Git as git + checkout
    participant Cfg as scripts/agents/config.sh
    participant Prompt as scripts/agents/prompts/&lt;role&gt;.md
    participant Logs as scripts/agents/logs/&lt;role&gt;/
    participant CCA as anthropics/claude-code-action@v1
    participant Claude as Anthropic API (configurable model)
    participant GH as GitHub API

    Cron->>Runner: dispatch event
    Runner->>App: mint installation token (APP_CLIENT_ID, APP_PRIVATE_KEY)
    App-->>Runner: short-lived token for llm-exe-bot[bot]
    Runner->>Git: checkout fetch-depth: 0 using bot token
    Runner->>Runner: git config user.name llm-exe-bot[bot]
    Runner->>Runner: setup-node@v6 node-version 24 cache npm
    Runner->>Runner: npm ci
    Runner->>Cfg: source scripts/agents/config.sh
    Cfg->>Cfg: create_agent_branch "<role>" [suffix]
    Cfg->>Git: checkout development, pull, checkout -b agent/&lt;role&gt;/&lt;date&gt;
    Cfg->>Logs: clock_in writes skeleton log file
    Logs-->>Cfg: returns absolute log path
    Cfg->>Prompt: sed -e 's|$BRANCH|...|g' -e 's|$LOG_FILE|...|g'
    Cfg->>Logs: build_prior_context cat last 3 logs (excluding current)
    Cfg->>Runner: write /tmp/agent-prompt.txt = template + prior context + Time Budget + Maintainer Instructions
    Runner->>CCA: run with --allowedTools "..." --max-turns N --model vars.ANTHROPIC_OPUS_LATEST or claude-opus-4-6
    CCA->>Claude: streaming inference
    Claude-->>CCA: tool calls (Bash, Read, Write, Edit, etc.)
    CCA->>GH: gh api (issues, PRs, comments) using bot token
    CCA->>Git: writes, commits, push origin agent/&lt;role&gt;/&lt;date&gt;
    CCA->>GH: gh pr create --base development
    CCA->>Logs: write Summary, Files Changed, Next Steps into log file
    Note over Runner: timeout-minutes: 30 (15 for reviewer)
    Runner->>Cfg: clock_out with job.status mapped to exit code
    Cfg->>Logs: stamp Finished UTC and Status completed, no-output, or interrupted
```

### 7.2. Prompt assembly

Every agent prompt is the concatenation of four pieces, in this order:

1. The Markdown template at `scripts/agents/prompts/<role>.md`, with two textual substitutions applied via `sed`:
   - `$BRANCH` -> the just-created branch (for example `agent/docs/2026-05-14`)
   - `$LOG_FILE` -> the absolute path of the run ledger
   - For the reviewer, `$PR_NUMBER` is also substituted.
   - For personas, `$PERSONA` is replaced by the contents of `prompts/personas/<persona>.md` and the host template is `prompts/_persona.md`.
   - For the curator, `render_curator_prompt` also fills `$PERSONA_LOGS` and `$PERSONA_LOG_COUNT`.
2. `build_prior_context` output: the last three log files from `scripts/agents/logs/<role>/` (excluding the current one), concatenated under a `## Prior Runs` header. This is what gives the task agents continuity. The function lives in [config.sh](../../scripts/agents/config.sh) next to `recent_logs` (it used to live in `maintain.sh`, which CI never sources, so CI agents silently got no prior context). It filters out the current log before taking three, so a run sees three prior logs, not two. Workflows call it as `build_prior_context ... || true` with no `2>/dev/null`: a failure shows in the job log but cannot fail the run. `personas-run.yml` doesn't call it, so persona and curator runs in CI start without prior context.
3. A `## Time Budget` block with the exact UTC start time and the UTC deadline (`+600 seconds` from now). The prompt tells the agent to run `date -u +%H:%M` periodically.
4. (Optional) `## Additional Instructions from Maintainer`, populated from the `instructions` workflow input.

This composite prompt is written to `/tmp/agent-prompt.txt` and the only line passed to `claude-code-action` is:

```
Read the file /tmp/agent-prompt.txt for your full instructions. Follow them exactly.
```

### 7.3. Tool allowlist and model

| Agent | `--allowedTools` | `--max-turns` | Model |
|-------|------------------|---------------|-------|
| docs | `Bash,Read,Write,Edit,Glob,Grep,WebFetch,WebSearch` | 50 | `vars.ANTHROPIC_OPUS_LATEST` or `claude-opus-4-6` |
| tester | same | 50 | `vars.ANTHROPIC_OPUS_LATEST` or `claude-opus-4-6` |
| coder | same | 50 | `vars.ANTHROPIC_OPUS_LATEST` or `claude-opus-4-6` |
| scout | same | 50 | `vars.ANTHROPIC_OPUS_LATEST` or `claude-opus-4-6` |
| personas (each) | same | 80 | `vars.ANTHROPIC_OPUS_LATEST` or `claude-opus-4-6` |
| curator | same | 80 | `vars.ANTHROPIC_OPUS_LATEST` or `claude-opus-4-6` |
| reviewer | `Bash,Read,Glob,Grep,WebFetch` (read-only set) | 60 | `vars.ANTHROPIC_OPUS_LATEST` or `claude-opus-4-6` |
| bot-respond | `Bash,Read,Write,Edit,Glob,Grep,WebFetch,WebSearch` | 90 | `vars.ANTHROPIC_OPUS_LATEST` or `claude-opus-4-6` |
| docs-sync | `Bash,Read,Write,Edit,Glob,Grep,WebFetch` | 80 | `vars.ANTHROPIC_OPUS_LATEST` or `claude-opus-4-6` |
| digest | `Bash,Read,Glob,Grep,Write` | 15 | `claude-sonnet-4-6` |

The reviewer is intentionally read-only at the tool level; it expresses its verdict via the `gh` CLI which is still routed through `Bash`. The digest writes only `/tmp/digest.html` and the subsequent step posts it via Microsoft Graph.

### 7.4. Backlog gate

`agent-run.yml`, `coder-run.yml`, and `personas-run.yml` all share the same gate job that runs first:

- Caps: `MAX_BOT_PRS=20`, `MAX_ISSUES=40`.
- Counts: `gh pr list --state open --author "app/llm-exe-bot" --limit 200 --json number -q 'length'` and `gh issue list --state open --limit 200 --json number -q 'length'`.
- If either is over its cap, the gate emits a workflow warning and sets `proceed=false`. Downstream jobs check `needs.gate.outputs.proceed == 'true'`.
- `workflow_dispatch` bypasses the gate. Cron does not.

This prevents the bots from drowning the maintainer when the queue is already deep.

### 7.5. Branch creation contract (`create_agent_branch`)

```
git checkout development
git pull origin development
git checkout -b agent/<role>/<DATE_STAMP>[-<suffix>]
```

Three properties matter:

- The branch is always cut from a freshly pulled `development`.
- The branch name encodes role and date; the coder additionally encodes the issue number so its matrix can run side by side without collisions.
- The function silences stdout (`&>/dev/null`) so the branch name itself is the only thing on stdout. Callers capture it with `branch=$(create_agent_branch "$agent")`.

### 7.6. Clock-in / clock-out contract

`clock_in <agent> <branch>` writes a skeleton log file with this shape:

```
# <agent> agent - <ISO>
- **Branch**: <branch>
- **Started**: <UTC ISO>
- **Finished**: -
- **Status**: running
## Summary
_Pending - agent will fill this in._
## Files Changed
_Pending - agent will fill this in._
## Next Steps
_Pending - agent will fill this in._
```

Every section of that skeleton starts as the same `_Pending ..._` placeholder line, and `log_has_content <log_file>` is what tells a real run from a dead one: it returns 0 when fewer than three copies of the placeholder remain (so the agent filled at least one section in), and 1 when all three are still there or the file is missing.

`clock_out <log_file> <exit_code>` rewrites the `Finished` line and flips `Status: running` to one of three values:

| Condition | Status stamped |
|-----------|----------------|
| `exit_code` non-zero | `interrupted` |
| exit 0, but `log_has_content` is false | `no-output` |
| exit 0 and at least one section written | `completed` |

A missing log file is never called `no-output`: if the prompt step failed before `clock_in` ran there is nothing to stamp, and `clock_out` leaves it alone.

`clock_out` always returns 0. It is the last command of the "Clock out" step in six workflows and GitHub runs those steps under `bash -e`, so a non-zero return would fail the job with a bare exit code and nothing else. Instead, a `no-output` run in CI (`GITHUB_ACTIONS=true`) emits a `::warning title=Agent wrote no output::` annotation on the run. Local callers in [scripts/maintain.sh](../../scripts/maintain.sh) call `log_has_content` themselves after `clock_out` and `warn` on the same case, so a no-output run is visible in both places. The clock-out step uses `if: always()` so an agent crash still stamps a finish time.

### 7.7. Exit code semantics

| Exit code | Source | Meaning | Effect |
|-----------|--------|---------|--------|
| 0, log written | Job succeeded | Agent completed within budget. | Status `completed` in the log. |
| 0, log all placeholders | Job succeeded but the agent did nothing | Agent started, wrote no findings, exited clean. | Status `no-output` in the log, plus a `::warning::` annotation in CI and a `warn` line locally. The job itself stays green. |
| any non-zero | Anthropic action failure, timeout, or hook error | Agent was interrupted. | Status `interrupted` in the log; the next run reads this log under Prior Runs and decides whether to resume. |

---

## 8. Agent Roster (Roles, Scopes, I/O Contracts)

Each agent has a sharp scope. Crossing it is a review failure.

```mermaid
flowchart TB
    classDef writer fill:#1f2937,color:#fff,stroke:#111
    classDef readonly fill:#374151,color:#fff,stroke:#111
    classDef meta fill:#0f172a,color:#fff,stroke:#111

    subgraph taskagents["Task agents (open PRs to development)"]
        docs["docs agent\nscope: docs/, examples/, *.md\nrefuses to touch src/"]:::writer
        tester["tester agent\nscope: *.test.ts and utils/\nrefuses to touch non-test src"]:::writer
        coder["coder agent\nscope: src/**/*.ts + co-located tests\nmatrix per assigned issue"]:::writer
    end

    subgraph research["Research and feedback (no code)"]
        scout["scout agent\nfiles issues from provider docs\nno PRs"]:::readonly
        beginner["beginner persona"]:::readonly
        critic["harsh-critic persona"]:::readonly
        speed["speed-runner persona"]:::readonly
        enterprise["enterprise persona"]:::readonly
    end

    subgraph gatekeepers["Gatekeepers"]
        curator["curator\nreads this run's persona logs\n(artifact handoff, not the repo)\npromotes signal, files issues"]:::meta
        reviewer["reviewer\nreviews development PRs\napprove, request changes, or close"]:::meta
    end

    subgraph human["Human"]
        maint["maintainer (gregreindel)\nthe only one who merges"]
    end

    beginner --> curator
    critic --> curator
    speed --> curator
    enterprise --> curator
    curator -- files issues --> coder
    scout -- files issues --> coder
    coder -- PR --> reviewer
    docs -- PR --> reviewer
    tester -- PR --> reviewer
    reviewer -- approve or change requests --> maint
    maint -- merges to development --> coder
```

### 8.1. Per-agent contract

| Agent | Trigger source | Reads | Writes | Outputs |
|-------|----------------|-------|--------|---------|
| docs | `agent-run.yml` cron `0 10 * * 2,5` or dispatch | CLAUDE.md, src/index.ts, src/**, docs/**, examples/** | docs/**, *.md, examples/**, log file | One PR titled `docs: update documentation to match current API` against `development`. Files issues with label `bug` if it spots source bugs. |
| tester | `agent-run.yml` cron `0 9 * * 1,4` or dispatch | `npm test` coverage, src/**, existing *.test.ts | new and modified *.test.ts, log file | One PR titled `test: improve test coverage`. May file `bug` issues for findings (and `breaking` if the bug is public-API-shaped). |
| coder | `coder-run.yml` cron `0 8 * * 1,4` or dispatch; one job per unclaimed issue, matrix max 5, `max-parallel: 1` | The assigned issue body, src/**, *.test.ts, CLAUDE.md known issues | src/**/*.ts, *.test.ts, log file | One PR per issue titled `fix: …` or `feat: …`, body includes `Fixes #N`. Posts a plan comment on the issue before coding. |
| scout | `agent-run.yml` cron `0 11 * * 1` or dispatch | src/llm/**, provider documentation URLs, `/tmp/all-issues.json` | Issues only; comments on existing issues when duplicate detected | Zero or more issues with labels `enhancement`, `bug`, `needs-discussion`, or `breaking`. Tags `@gregreindel` for breaking or imminent deprecations. |
| beginner / harsh-critic / speed-runner / enterprise | `personas-run.yml` (random subset by dispatch, all four on cron Sunday) | CLAUDE.md, README.md, docs/, examples/ | log file only | A persona log file with categorized findings (`genuine-bug`, `confusing`, `rough-edge`, `suggestion`). |
| curator | `personas-run.yml` final job (waits for persona matrix) or local `maintain.sh curator <log.md>...` | Only this run's persona logs, staged as `<persona>/<file>.md` under `$PERSONA_LOGS`, plus `/tmp/all-issues.json` and CLAUDE.md | Issues plus comments on existing issues; updates own log | Triaged issues with labels `bug`, `documentation`, `enhancement`, `testing`. |
| reviewer | `agent-review-pr.yml` on `opened` non-fork PRs targeting `development`, or via `workflow_dispatch` (dispatched by bot-respond for re-review) | The PR diff, the PR description, CLAUDE.md | A single `gh pr review` call (approve, request-changes, or close) plus own log; decide job auto-approves when tests pass and verdict is approve | Verdict on the PR. Does not push commits. |
| bot-respond | `bot-respond.yml` on issue or PR comment mentioning `@llm-exe-bot` from OWNER/MEMBER/COLLABORATOR | The comment body and any referenced PR diff | Comments on the issue or PR; can dispatch `agent-review-pr.yml` for review requests; if asked to fix, commits and pushes to the existing PR branch (never creates a new PR) | A reply comment; optionally code commits on the existing branch; optionally a dispatched review pipeline. |
| digest | `agent-digest.yml` Monday cron | Last 7 days of issues, last 20 PRs, recent agent logs, last 3 releases | `/tmp/digest.html` only | HTML body posted via Microsoft Graph to `MARKETING_EMAILS`. |

---

## 9. Workflow Catalog

One detailed entry per file. Each entry includes the inputs, the gate logic, the steps, the outputs, and the side effects. A second-pass replica can copy these exactly.

### 9.1. `agent-run.yml` - Task agents on a schedule

```mermaid
flowchart LR
    A[cron or dispatch] --> B[gate job]
    B -->|proceed=false| Z[skip]
    B -->|proceed=true| C[run-agent job]
    C --> D[mint bot token]
    D --> E[checkout fetch-depth 0]
    E --> F[git config bot identity]
    F --> G[setup-node 24 cache npm]
    G --> H[npm ci]
    H --> I{event is schedule?}
    I -->|yes| J[Pick agent from cron string]
    I -->|no| K[use inputs.agent]
    J --> L[Build prompt step]
    K --> L
    L --> M[Run agent step\nclaude-code-action@v1\nmodel configurable, max-turns 50]
    M --> N[Clock out\nstatus from job.status]
```

| Field | Value |
|-------|-------|
| Triggers | `workflow_dispatch` with `agent` choice in `docs|tester|coder|scout` and free-form `instructions` string; cron `0 9 * * 1,4` (tester), `0 10 * * 2,5` (docs), `0 11 * * 1` (scout). The coder is NOT scheduled here; it has its own workflow. |
| Concurrency | `agent-${{ inputs.agent || schedule }}`, `cancel-in-progress: false` |
| Permissions | `contents: write`, `pull-requests: write`, `issues: write`, `id-token: write` |
| Timeout | 30 minutes |
| Gate | Same backlog gate described in 7.4. Dispatch bypasses; cron honors. |
| Prompt input | `agent` selects the prompt file; `instructions` is appended verbatim as `## Additional Instructions from Maintainer` and is the only knob a maintainer has to redirect a scheduled run. |
| Output | A new branch `agent/<role>/<date>`, a log file in `scripts/agents/logs/<role>/`, optionally one PR against `development` (docs, tester), optionally one or more issues (scout, or any agent that spots an out-of-scope bug). |
| Downstream triggers | The bot PR fires `tests.yml` and `agent-review-pr.yml`. The bot identity is what makes that possible; the default `GITHUB_TOKEN` would not. |

Cron-to-agent mapping is hard-coded in the `Pick agent for scheduled runs` step:

```
"0 9 * * 1,4"   -> tester    (Mon, Thu)
"0 10 * * 2,5"  -> docs      (Tue, Fri)
"0 11 * * 1"    -> scout     (Mon)
```

### 9.2. `coder-run.yml` - Coder fan-out across open issues

Three jobs: `gate`, `find-issues`, `run-coder` (matrix).

| Field | Value |
|-------|-------|
| Triggers | `workflow_dispatch` (no inputs) and cron `0 8 * * 1,4` |
| Permissions | `contents: write`, `pull-requests: write`, `issues: write`, `id-token: write` |
| Timeout | 30 minutes per matrix leg |

`find-issues` job filters using `gh issue list ... --json number,labels` plus `jq`. The selection rule, in plain English:

1. Candidate issues are those with at least one label in `{bug, enhancement, agent-ok}` and no label in `{breaking, needs-discussion, on-hold}`.
2. Compute a `claimed` set by scanning all open PRs, from any author, for `closes #N`, `fixes #N`, or `resolves #N` (case-insensitive) in title or body.
3. Subtract `claimed` from candidates.
4. Cap at 5 issues.

The result is fed to the `run-coder` matrix as `matrix.issue`. The matrix is `max-parallel: 1` so PRs are produced serially and do not collide on branch creation.

Each matrix leg appends an extra block to the prompt:

```
## Assigned Issue
You MUST work on issue #<N>. Do not pick a different issue. Read it with:
gh issue view <N>
```

### 9.3. `personas-run.yml` - Personas plus curator

Four jobs: `gate`, `pick-personas`, `run-persona` (matrix), `run-curator`.

| Field | Value |
|-------|-------|
| Triggers | `workflow_dispatch` with `count` choice (`1|2|3|4`, default `2`); cron `0 6 * * 0` (Sunday) |
| Selection | `pick-personas` shuffles `beginner harsh-critic speed-runner enterprise` and takes `count` of them. Output is a JSON array consumed by the matrix. |
| Persona matrix | `max-parallel: 1`, 20-minute timeout per leg, `vars.ANTHROPIC_OPUS_LATEST` or `claude-opus-4-6`, 80 turns. Each persona writes only its own log file; it does not commit code. After the agent step, the assembled `/tmp/agent-prompt.txt` is uploaded as an artifact (`agent-prompt-persona-<name>-<run_id>`, 7-day retention) for debugging. |
| Findings handoff | After `clock_out`, `stage_persona_log` copies the findings log to `/tmp/persona-log-upload/<persona>/<file>.md` and that directory is uploaded as `persona-log-<persona>-<run_id>` (7-day retention, `if-no-files-found: warn`). The log lives in the runner checkout and is never committed, so this artifact is the only way it reaches the curator. |
| Curator turns | 80 (matches the persona budget). |
| Curator log artifact | After `clock_out`, the curator log itself is uploaded as `curator-log-<run_id>` (90-day retention, `if-no-files-found: warn`). Kept far longer than the 7-day persona logs because a duplicate issue can go unnoticed for weeks and this log is the only copy of the dedup audit trail. `upload-artifact` caps the value at the repository's retention limit. |
| Curator job | Depends on `gate` and `run-persona`. Runs even if some persona matrix legs failed, as long as the matrix was not cancelled: `if: always() && needs.gate.outputs.proceed == 'true' && needs.run-persona.result != 'cancelled'`. It downloads `persona-log-*-<run_id>` into `/tmp/persona-logs` with `merge-multiple: true` (`continue-on-error`), so the layout is `<persona>/<file>.md` at any persona count, then reads only those logs and files GitHub issues. Reading `scripts/agents/logs/personas/` in the repo is explicitly forbidden: those findings already have issues. Zero logs is a valid no-op (`::warning`, the prompt handles it). |
| Output | Zero or more GitHub issues and issue comments (deduplicated against `/tmp/all-issues.json`). Nothing is committed: each persona log stays in its runner checkout and leaves the run only as `persona-log-<persona>-<run_id>` (7-day retention), and the curator log in `scripts/agents/logs/curator/` leaves only as `curator-log-<run_id>` (90-day retention). Neither job has a commit or push step. The token can push, and the curator once committed its own log and opened a PR unprompted (#494). |

### 9.4. `agent-review-pr.yml` - Reviewer

Three jobs: `tests`, `review`, `decide`. Tests and review run in parallel; decide waits for both.

| Field | Value |
|-------|-------|
| Triggers | `pull_request` `opened` and `synchronize` on `main` or `development`; `workflow_dispatch` with `pr_number`, `base_ref`, `head_ref` inputs (dispatched by `bot-respond.yml` for re-review) |
| Job filters | `tests`: `base_ref == 'development'` OR dispatch with `inputs.base_ref == 'development'`. `review`: `(base_ref == 'development' && action == 'opened' && head.repo.full_name == github.repository)` OR dispatch with `inputs.base_ref == 'development'`. `decide`: `always() && ((base_ref == 'development' && head.repo.full_name == github.repository)` OR dispatch equivalent`)`. |
| Fork guard | `review` and `decide` both require `github.event.pull_request.head.repo.full_name == github.repository`. Fork runs get no repository secrets, so the App-token mint would fail with a red X on every external contribution; skipping is intended and a maintainer reviews fork PRs directly. `decide` needs the guard most: it mints both App tokens and is not gated to `opened`, so it would fail on every push. Deliberately not switched to `pull_request_target`, which would hand secrets to a job checking out untrusted code. `tests` needs no secrets and still runs on fork PRs. The guard sits only in the `pull_request` half of each condition: a "@llm-exe-bot re-review" dispatch on a fork PR runs all three jobs with secrets, and `tests` checks out the fork's code with `gh pr checkout`. |
| Tests job | Node 18/20/22/24 matrix, mirrors `tests.yml` (cache action, `npm install`, `npm run typecheck` on Node 24 only, `npm run test`; no coverage upload). Timeout 20m. Runs on opened, synchronize, and dispatch. On `workflow_dispatch`, an extra `gh pr checkout` step checks out the PR code. |
| Review job | Auth via `llm-exe-review-bot[bot]` App token (`LLM_EXE_REVIEW_BOT_CLIENT_ID`/`LLM_EXE_REVIEW_BOT_PRIVATE_KEY`). `allowed_bots: "llm-exe-bot[bot]"`. Tools: `Bash,Read,Glob,Grep,WebFetch` (read-only). Model: `vars.ANTHROPIC_OPUS_LATEST` or `claude-opus-4-6`. Verdict written to `/tmp/review-verdict.txt` and exposed as job output. Timeout 15m, 60 max-turns. |
| Decide job | Reads review verdict and tests result. Approves only when `verdict == approve AND tests == success`. Mints its own review bot token for `--approve` and a regular bot App token (`APP_CLIENT_ID`/`APP_PRIVATE_KEY`) only for `gh pr ready`. Only promotes draft to ready for `agent/*` branches. Timeout 5m. |
| Prompt substitutions | `$PR_NUMBER`, `$LOG_FILE`, `$PR_CONTEXT` (bot agent vs human contributor, computed from head_ref prefix). Substitution uses `perl -0pe` with env vars (not `sed`). |
| Output | Exactly one of: `gh pr review --approve` (with optional `gh pr ready`), `gh pr review --request-changes`, `gh pr close`. Plus a log file in `scripts/agents/logs/reviewer/`. |

### 9.5. `agent-digest.yml` - Weekly HTML email

```mermaid
flowchart LR
    A[Monday 11:00 UTC cron] --> B[Generate digest\nclaude-sonnet-4-6\n15 turns]
    B --> C[Write /tmp/digest.html]
    C --> D[Exchange Azure client credentials\nfor Graph token]
    D --> E[POST graph.microsoft.com\n/v1.0/users/SMTP_USERNAME/sendMail]
    E --> F[Marketing distribution list\nreceives the digest]
```

Sources the agent must consult:

```
gh issue list --state all --since "$(date -u -d '7 days ago' +%Y-%m-%dT%H:%M:%SZ)" --limit 50
gh pr list --state all --limit 20
scripts/agents/logs/*/  for the past week
gh release list --limit 3
```

Sections the digest must contain, in order:

- **What shipped** (merged PRs, releases cut)
- **Open PRs** (waiting for review)
- **Issues filed** (new bugs, enhancements, breaking)
- **Agent activity** (per-agent recap from logs)
- **Needs attention** (urgent, blocked, stale)

Body must be HTML fragment (no `<html>` / `<body>` tags) and must be the only thing in `/tmp/digest.html`. The `Send digest email` step JSON-encodes the file via `jq -Rs .`, builds a `toRecipients` array from a comma-separated `MARKETING_EMAILS` secret, and posts to Microsoft Graph with subject `llm-exe weekly digest - <Mon DD>`.

### 9.6. `bot-respond.yml` - Mention responder

| Field | Value |
|-------|-------|
| Trigger | `issue_comment` `created` |
| Filter | Comment body contains `@llm-exe-bot`, comment author is not the bot itself, and author association is `OWNER`, `MEMBER`, or `COLLABORATOR`. Public users cannot summon the bot. |
| Timeout | 20 minutes |
| Tools | Full write set (`Bash,Read,Write,Edit,Glob,Grep,WebFetch,WebSearch`); 90 turns; `vars.ANTHROPIC_OPUS_LATEST` or `claude-opus-4-6` |
| Rules baked into the prompt | Three modes: (1) dispatch review pipeline via `gh workflow run agent-review-pr.yml` when a review is requested, (2) read-only Q-and-A, (3) write-mode revision. Write mode is allowed only on explicit ask. Must check out the existing PR branch with `gh pr checkout <N>`, must push to that branch, must NOT create new PRs or branches, must NOT add `Co-Authored-By` lines, must run `npm test` and `npm run typecheck` before committing. |

### 9.7. `tests.yml` - Jest matrix on PRs

| Field | Value |
|-------|-------|
| Triggers | `pull_request` on `main`, `push` on `main`, plus dispatch |
| Push rationale | Coverage upload is gated to Node 24.x. Without a `push` event on `main`, every Coveralls record is tagged with the source PR head branch (development / feature branches), so the docs-site badge that filters with `?branch=main` renders "unknown". The `push` trigger on `main` (always reached via `auto-merge-main-pr.yml`) produces a Coveralls record tagged for `main`. |
| Bypass | Job-level `if` skips when `pull_request.base.ref == 'development' && pull_request.head.ref == 'bump-version-branch'`. On `push` and `workflow_dispatch` `pull_request` is null, so the bypass is false and the matrix runs. |
| Matrix | Node 18, 20, 22, 24 |
| Steps | `actions/checkout@v6` -> `actions/setup-node@v6` with `cache: npm` -> reusable cache action -> `npm install` -> `npm run typecheck` on Node 24 only -> `npm run test` -> coverage upload on Node 24 only |
| Typecheck rationale | ts-jest transpiles with `isolatedModules` and reports no type diagnostics, so the compile-time assertions in `*.test.ts` files pass regardless of whether they hold. The `npm run typecheck` step is what enforces them. Type errors are not node-version dependent, so the step is gated to `matrix.node-version == '24.x'`. |

Note: this workflow does not use the App token. It only needs reads.

### 9.8. `test-package.yml` - Real-provider examples test

| Field | Value |
|-------|-------|
| Trigger | `workflow_dispatch` only (PR trigger commented out); dispatch must be authored by `gregreindel` |
| Environment | `Examples Test` |
| Provider keys exposed | OpenAI, Anthropic, Gemini, xAI, DeepSeek (all real keys) |
| Flow | Build package, `npm pack`, extract the tarball into `temp_extract/`, replace `dist/` with the packed `dist/`, then `cd examples && npm install`, then `npm run test-examples` with `NODE_OPTIONS=--max-old-space-size=4096 --experimental-vm-modules`. |

This is the only place real provider keys are used. It exists so the maintainer can prove that a packed artifact actually runs end to end before publishing.

### 9.9. `pack-package.yml` - Build artifact on dev close

| Field | Value |
|-------|-------|
| Trigger | `pull_request` `closed` to `development`, plus dispatch |
| Bypass | Skip the `bump-version-branch` head |
| Output | `actions/upload-artifact@v7` with name `package`, contents `llm-exe-*.tgz`, retention 30 days |

### 9.10. `cache-cleanup.yml` - Actions cache GC

| Field | Value |
|-------|-------|
| Triggers | `pull_request` `closed` (same-repo PRs only: a fork PR's run has no secrets and a read-only token), `release` `published`, dispatch with optional `branch` input |
| Auth | Job `GITHUB_TOKEN` with `actions: write`, the only permission the workflow requests. No App token. |
| Behavior | Resolves three refs: `pr_ref` (`refs/pull/<N>/merge` on PR events), `branch_ref` (head ref on PR, target commitish on release, input or current ref on dispatch), and `tag_ref` (`refs/tags/<tag>` on release). For each non-empty ref it lists caches with `gh actions-cache list -B <ref> -L 100`, deduplicates keys, and deletes them. The `development` branch is explicitly skipped. |

### 9.11. `update-prs-with-development.yml` - On-demand rebase nudger

| Field | Value |
|-------|-------|
| Trigger | `workflow_dispatch` only (cron removed, push trigger commented out) |
| Permissions | `contents: write`, `pull-requests: write` |
| Action | For every non-draft open PR targeting `development`, call `gh pr update-branch <N>`. Draft PRs are skipped. Failures (conflicts or already-up-to-date) are silently skipped. |
| Output | Open PRs are kept in lockstep with `development`, so when a developer (or another agent) comes back to a stale PR, they do not face an avalanche of merge conflicts. |

### 9.12. `check-semantic-versioning.yml` - Block stale PRs into main

| Field | Value |
|-------|-------|
| Trigger | `pull_request` on `main` only |
| Check | `package.json .version` must be strictly greater than the latest `^v\d+\.\d+\.\d+$` tag. Compares by converting `X.Y.Z` to `X*1_000_000 + Y*1_000 + Z`. |
| Failure | Exit 1, which blocks the merge until the version is bumped (the `draft-main-pr.yml` workflow handles the bump automatically). |
| Success contract | Emits a success check that other workflows consume by `workflow_run` (`auto-merge-main-pr.yml` listens). |

### 9.13. `draft-main-pr.yml` - Maintains the development -> main PR

This is the most procedural workflow in the repo. It runs on every push to `development` and on every release published. The version-bump merge is a push too; its run finds the version already ahead of the tag and only refreshes the draft PR. Runs are serialized by the `release-draft-pr` concurrency group. Merged PR titles go to a file in `RUNNER_TEMP`, never to `GITHUB_ENV`.

```mermaid
flowchart LR
    A[Trigger] --> B[Get latest v* tag]
    B --> C[Read package.json version]
    C --> D{package &gt; tag?}
    D -->|no| E[BUMP_VERSION=true]
    D -->|yes| F[BUMP_VERSION=false]
    E --> G[Check PR exists development to main]
    F --> G
    G --> H[Compute merged PR titles between merge-base and dev]
    H --> I{New commits dev to main?}
    I -->|no| Z[exit]
    I -->|yes BUMP=true| J[Bump patch in package.json]
    J --> K[Push bump-version-branch]
    K --> L[Open PR, --admin --squash --delete-branch]
    L --> M[Create or update draft PR dev to main]
    I -->|yes BUMP=false| M
```

Outputs:

- Always: a fresh or updated draft PR titled `Draft PR for release version v<X.Y.Z>` whose body lists all merged PRs from the dev<->main merge-base to `development`.
- Sometimes: a self-merged `bump-version-branch -> development` PR that bumps `package.json` patch by 1.

PR body truncation: capped at 65000 characters.

### 9.14. `create-draft-release.yml` - Maintains the draft release

| Field | Value |
|-------|-------|
| Trigger | `pull_request` `closed` to `main` (`merged == true`) and dispatch |
| Behavior | Lists every release with `draft == true` and deletes each one via `gh api -X DELETE`. Then reads `package.json .version`, formats `vMAJOR.MINOR.PATCH`, creates a draft release with `generate_release_notes: true`, then cleans the auto-generated body by removing lines matching `chore: bump version`, `Draft PR for release`, `Bump Version on PR to Main`, `docs: sync` (case-insensitive) and stripping ` by @user in ` attributions. The cleaned body is PATCHed back onto the release. |

### 9.15. `auto-merge-main-pr.yml` - Auto-merge gate

| Field | Value |
|-------|-------|
| Triggers | `workflow_run` on `Release / Check Semver` completion; `pull_request` `ready_for_review` or `synchronize` on `main` |
| Run filter | `workflow_run` must be `success` and head branch must be `development`; or any pull_request event. |
| Steps | Resolves the open PR with base `main` head `development` that is NOT draft; polls every 30 seconds up to 20 times until no non-`auto-merge` check is in gh's `pending` bucket, and exits 1 (fail closed) if any are still pending after 10 minutes; if any check is in the `fail` or `cancel` bucket, exits 1; otherwise `gh pr merge <N> --merge --admin --repo <owner>/<repo>`. |
| Identity | App token. |

### 9.16. `publish-release.yml` - npm publish on release

| Field | Value |
|-------|-------|
| Triggers | `release` `published` and dispatch |
| Pre-checks | Release must target `main`; dispatch actor must equal `gregreindel`. |
| Examples tests | New `run-examples-tests` job runs before publish. Uses the `Examples Test` environment with real provider keys (OpenAI, Anthropic, Gemini, xAI, DeepSeek, AWS). Builds, packs, extracts tarball, replaces dist/, installs examples deps, runs `npm run test-examples`. |
| Build | `npm install` then `npm run build:package`. |
| Publish step | Reads `package.json .version`. If the version has no `-` suffix, runs `npm run publish-main` (stable, `latest` dist-tag). If the version has a `-CHANNEL` suffix where CHANNEL starts with letters (e.g. `-beta.0`, `-rc.1`, `-alpha.2`), runs `npm publish --provenance --tag $CHANNEL` directly. If the version has a `-` but no alphabetic channel (e.g. `3.0.0-1234`), the step exits 1 to refuse silently clobbering the `latest` dist-tag. |
| Failure rollback | Separate `revert-to-draft` job: `if: always() && github.event_name == 'release' && (needs.run-examples-tests.result == 'failure' \|\| needs.publish-npm-package.result == 'failure')`. Mints its own bot token, patches the release back to `draft: true`, and prepends a warning banner with the specific failure reason and workflow URL. Then tries to delete the failed tag (the tag ruleset blocks this in practice, so it logs and moves on), and resets `package.json` on `development` to the failed version via an `--admin` bot PR plus retitles the open release PR. That revert only runs when every remaining stable `v*` tag (read with `git ls-remote`) is older than the failed version; otherwise it logs a notice and leaves `development` alone, since `draft-main-pr.yml` would bump it straight back. |

### 9.17. `deploy-docs.yml` - VitePress to S3 plus CloudFront

| Field | Value |
|-------|-------|
| Triggers | `release` `published` (must target `main`) and dispatch (must run from `development` or `main`) |
| Auth | OIDC -> assume `vars.AWS_ROLE_DEPLOY_ARN` in `vars.AWS_REGION` |
| Versioning | `PACKAGE_ID = <package.json version>-<unix-timestamp>`; injected into `docs/.env` as `VITE_PACKAGE_ID` so the built site knows its own identifier. |
| Build | `npm run docs:update-providers && npm run docs:build`. The `docs:build` script auto-runs `postdocs:build` (`node docs/.vitepress/scripts/verify-docs-build.mjs`), which fails the build if the sitemap has fewer than 40 pages or expected pages are missing. Output at `docs/.vitepress/dist`. |
| Ship | Copy to `s3://<bucket>/docs/<PACKAGE_ID>/`. Pull current CloudFront distribution config, set `.Origins.Items[0].OriginPath = "/docs/<PACKAGE_ID>"`, update with the captured ETag, invalidate `/*`. |

### 9.18. `test-github-action.yml` - Smoke test for llm-exe GitHub Action

| Field | Value |
|-------|-------|
| Trigger | `workflow_dispatch` with `provider` (choice: `openai.chat.v1`, `anthropic.chat.v1`) and `model` (string, default `gpt-4o-mini`) |
| Permissions | `contents: read` |
| Timeout | 5 minutes |
| External action | `llm-exe/github-action@v1` |
| Secrets | `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` (passed as env vars to the action step) |
| Behavior | Calls the external action with a system prompt, a Handlebars-templated message (`"Return exactly this text and nothing else: llm-exe action smoke test for {{name}}"`), data (`{"name": "GitHub Actions"}`), and parser `string`. Asserts that both `outputs.result` and `outputs.json` are non-empty, and that `outputs.result` contains the expected rendered string. |
| Output | Pass/fail status only. No artifacts, no PRs, no issues. |

This workflow is standalone: it does not interact with any other workflow in the repo. It exists so the maintainer can verify that the external `llm-exe/github-action` works end to end with real provider credentials.

### 9.19. `a11y-docs.yml` - Pa11y accessibility scan on the built docs

| Field | Value |
|-------|-------|
| Trigger | `workflow_dispatch` plus `pull_request` filtered to paths `docs/**`, `.github/a11y/**`, and `.github/workflows/a11y-docs.yml` (the URL list and Pa11y baseline are now stable, so PRs gate regressions past the committed baseline). Uses `pull_request`, not `pull_request_target`. |
| Permissions | `contents: read` only; no App token, no bot identity, no secrets referenced |
| Timeout | 15 minutes |
| Concurrency | not set |
| Steps | `actions/checkout@v5` -> `./.github/actions/setup-node` -> `npm install` -> `npm run docs:update-providers && npm run docs:build` (the latter auto-runs the `postdocs:build` sitemap guard) -> background `npx serve@14 docs/.vitepress/dist -l 4173` with a 30-second poll loop against `http://127.0.0.1:4173/` -> `npx pa11y-ci@3 --config .github/a11y/pa11yci.json` -> stop-server step gated `if: always()` that kills the pid recorded at `/tmp/serve.pid`. |
| External calls | `registry.npmjs.org` (npm + npx) and the loopback static server. No outbound to GitHub APIs, Anthropic, AWS, Microsoft Graph, or any provider. |
| Output | Job pass/fail and pa11y-ci stdout in the run log. Does not open PRs, file issues, or commit anything. |
| Security note | The workflow's header comment explicitly states it does not consume any user-controlled `github.event.*` input inside `run:` blocks, which is why the `pull_request` trigger (not `pull_request_target`) is safe with only `contents: read`. The URL list and Pa11y config live under `.github/a11y/`, which is repo-owned. |

This workflow is standalone like `test-github-action.yml`: it does not interact with any other workflow in the repo. It exists so the maintainer can verify the published docs site stays accessible.

### 9.20. `docs-sync-trigger.yml` - Push detector for docs-sync

| Field | Value |
|-------|-------|
| Trigger | `push` to `development` on `.github/workflows/**`, `.github/actions/**`, `.github/vitals/**`, `scripts/maintain.sh`, `scripts/agents/config.sh`, `scripts/agents/prompts/**`, `package.json`. Docs and agent logs are left out so doc PRs do not retrigger it. |
| Permissions | `contents: read`; the dispatch uses the `llm-exe-bot[bot]` App token |
| Concurrency | `docs-sync-trigger`, `cancel-in-progress: false`, `queue: max` |
| Behavior | Diffs `github.event.before` against `HEAD` for those paths and, if anything changed, dispatches `docs-sync.yml` on `development` with the comma-separated list as `target`. |
| Known limit | At most 100 runs can be pending. GitHub cancels any past that, and those pushes' files are not synced. |

### 9.21. `docs-sync.yml` - Keeps the deep dives in sync

| Field | Value |
|-------|-------|
| Trigger | `workflow_dispatch` with `target` (string) and `full_refresh` (boolean, default false). Usually dispatched by `docs-sync-trigger.yml`. |
| Permissions | `contents: write`, `pull-requests: write`, `issues: write` |
| Timeout | 30 minutes for the job; the prompt gives the agent a 10-minute budget |
| Concurrency | `docs-sync`, `cancel-in-progress: false`, `queue: max` |
| Agent | `claude-code-action@v1`, `--max-turns 80`, model `vars.ANTHROPIC_OPUS_LATEST` or `claude-opus-4-6`, tools `Bash,Read,Write,Edit,Glob,Grep,WebFetch` |
| Behavior | Resolves the changed file list, builds the prompt from `scripts/agents/prompts/docs-sync.md`, and runs the agent on `agent/docs-sync/<YYYY-MM-DD>`. Exits without an agent run when the list is empty. |
| Output | Draft PR to `development` touching only `.github/docs/`, plus a run log. No PR when nothing is out of date. |

### 9.22. `vitals.yml` - Refreshes AUTOMATION.md

| Field | Value |
|-------|-------|
| Trigger | Cron `0 8 * * *` plus `workflow_dispatch`. The job skips when the actor is `llm-exe-bot[bot]`, unless dispatched. |
| Permissions | `contents: write`, `pull-requests: read`, `issues: read` |
| Timeout | 10 minutes |
| Concurrency | `vitals`, `cancel-in-progress: true` |
| Behavior | Runs `.github/vitals/generate.sh AUTOMATION.md` on `development` and commits directly to that branch if the file changed. A failed push is rebased and retried once. No LLM call. |
| Commit message | `chore: refresh automation vitals`, never with `[skip ci]`: the commit becomes the head of the `development` to `main` PR, and `[skip ci]` would stop its required checks from reporting. |

---

## 10. End-to-End Data Flows

### 10.1. The agent run object model (one run)

```mermaid
classDiagram
    class AgentRun {
        +string agent
        +string branch
        +string log_file
        +string started_at_utc
        +string finished_at_utc
        +string status
        +string prior_runs[]
        +string instructions
    }
    class PromptTemplate {
        +string body
        +substitute(BRANCH, LOG_FILE)
    }
    class LogFile {
        +string Summary
        +string FilesChanged
        +string NextSteps
        +write_skeleton()
        +stamp_finish(exit_code)
    }
    class GitBranch {
        +string name
        +string base
    }
    class GitHubPR {
        +int number
        +string base
        +string head
        +string title
        +string body
    }
    AgentRun --> GitBranch
    AgentRun --> LogFile
    AgentRun --> PromptTemplate
    AgentRun --> GitHubPR : may produce
```

### 10.2. Persona -> Issue -> Coder -> PR -> Reviewer -> Maintainer

This is the canonical full circuit through the system.

```mermaid
sequenceDiagram
    autonumber
    participant Cron as personas-run cron (Sunday 06:00 UTC)
    participant Beg as beginner persona
    participant Crit as harsh-critic persona
    participant Spd as speed-runner persona
    participant Ent as enterprise persona
    participant Cur as curator
    participant GH as GitHub Issues
    participant Crn as coder-run cron (Mon/Thu 08:00 UTC)
    participant Cdr as coder agent
    participant CR as bot PR
    participant Tests as tests.yml
    participant Rev as reviewer agent
    participant Maint as maintainer

    Cron->>Beg: launch
    Cron->>Crit: launch
    Cron->>Spd: launch
    Cron->>Ent: launch
    Beg->>Beg: write log file with findings
    Crit->>Crit: write log file
    Spd->>Spd: write log file
    Ent->>Ent: write log file
    Cron->>Cur: run after persona matrix
    Cur->>Cur: read this run's persona logs (downloaded artifacts)
    Cur->>GH: gh issue create with dedup against /tmp/all-issues.json
    Cur->>Cur: upload own log as curator-log-(run_id), 90-day retention
    Crn->>Cdr: select up to 5 unclaimed issues
    Cdr->>GH: gh issue view N
    Cdr->>GH: post plan comment on issue N
    Cdr->>Cdr: implement fix + tests
    Cdr->>Cdr: npm test, typecheck, lint
    Cdr->>CR: gh pr create --base development title fix: ... body Fixes #N
    CR->>Tests: triggers tests.yml matrix (Node 18, 20, 22, 24)
    CR->>Rev: triggers agent-review-pr.yml on opened
    Rev->>Rev: read PR diff, CLAUDE.md, conventions
    Rev->>GH: gh pr review --approve OR --request-changes OR gh pr close
    Maint->>GH: merges PR to development
    Note over Maint, GH: triggers draft-main-pr and pack-package; agent-digest will mention it on Monday
```

### 10.3. Log feedback loop

Every task agent reads the last three logs of its role before writing the new one, and commits its log with its PR because it must persist across runs. Persona and curator runs in `personas-run.yml` are the exception: they get no prior-run context and commit nothing, so their logs persist only as run artifacts (see 9.3).

```mermaid
flowchart LR
    A[scripts/agents/logs/coder/2026-05-10.md] -->|cat| P[/tmp/agent-prompt.txt]
    B[scripts/agents/logs/coder/2026-05-11.md] -->|cat| P
    C[scripts/agents/logs/coder/2026-05-13.md] -->|cat| P
    P --> R[Claude reads under ## Prior Runs]
    R --> N[New file: scripts/agents/logs/coder/2026-05-14.md]
    N -->|next run| L[becomes input to next run's prior context]
```

---

## 11. Release Pipeline

The release pipeline is six workflows in a linear chain with a few human gates. Read it as six stages.

### 11.1. Happy path

```mermaid
flowchart LR
    classDef hum fill:#7c2d12,color:#fff,stroke:#000
    classDef stage fill:#581c87,color:#fff,stroke:#000

    H1[merge to<br/>development]:::hum
    S1["1. Draft<br/>draft-main-pr"]:::stage
    H2[mark draft<br/>ready for review]:::hum
    S2["2. Verify<br/>check-semantic-versioning"]:::stage
    S3["3. Merge<br/>auto-merge-main-pr"]:::stage
    S4["4. Stage<br/>create-draft-release"]:::stage
    H3[publish<br/>release]:::hum
    S5["5. Publish<br/>publish-release (npm)"]:::stage
    S6["6. Deploy<br/>deploy-docs (S3 + CF)"]:::stage

    H1 --> S1 --> H2 --> S2 --> S3 --> S4 --> H3
    H3 --> S5
    H3 --> S6
```

### 11.2. Stages, in plain text

| Stage | Trigger | What it does | What can fail it |
|-------|---------|--------------|------------------|
| 1. Draft | PR closed to `development` OR release published | Patch-bumps `package.json` if behind; creates or updates the draft PR from `development` to `main`. | No new commits to draft over, body exceeds 65000 chars. |
| 2. Verify | PR on `main` | Blocks if `package.json .version` is not strictly greater than the latest `v*` tag. | Version not bumped. |
| 3. Merge | `workflow_run` on stage 2 success, or PR sync on `main` | Polls non-`auto-merge` checks until none are pending (up to 20 x 30s), then `gh pr merge --admin`. | Any non-`auto-merge` check fails or is cancelled, or checks are still pending after 10 minutes. |
| 4. Stage | PR merged to `main` | Wipes existing drafts, creates a fresh draft release with cleaned auto-notes. | Empty draft list is OK; PATCH failure logs a warning only. |
| 5. Publish | release published, target `main` | `npm publish --provenance`. Stable versions go to the `latest` dist-tag via `npm run publish-main`; pre-release versions with an alphabetic channel (e.g. `-beta.0`, `-rc.1`, `-alpha.2`) are published with `--tag $CHANNEL`; pre-releases with no alphabetic channel are refused. OIDC attestation is explicitly requested. | Wrong branch, wrong actor (only `gregreindel`), npm error, OIDC token failure, pre-release version with no alphabetic channel. |
| 6. Deploy | release published, target `main` | Builds VitePress docs, ships to S3, rotates CloudFront OriginPath, invalidates `/*`. | Branch guard, OIDC denied, stale ETag on CloudFront. |

### 11.3. Failure paths

```mermaid
flowchart LR
    classDef stage fill:#581c87,color:#fff,stroke:#000
    classDef fail fill:#7c2d12,color:#fff,stroke:#000

    S1["Stage 1 Draft"]:::stage -- behind tag --> F1["bump-version-branch<br/>--admin --squash --delete-branch"]:::fail
    F1 -. loops back to .-> S1

    S2["Stage 2 Verify"]:::stage -- version not bumped --> F2["exit 1<br/>PR cannot merge"]:::fail
    S3["Stage 3 Merge"]:::stage -- check fail, cancel, or still pending --> F3["exit 1<br/>PR stays open"]:::fail
    S5["Stage 5 Publish"]:::stage -- npm error --> F5["PATCH release back to draft<br/>prepend warning banner<br/>preserve original body"]:::fail
    S6["Stage 6 Deploy"]:::stage -- OIDC or ETag fail --> F6["job fails<br/>no live rotation<br/>S3 has new files but CloudFront still points to old"]:::fail
```

Version increment rules, summarized from `draft-main-pr.yml` and `check-semantic-versioning.yml`:

1. `package.json .version` is the source of truth.
2. `draft-main-pr.yml` patch-bumps automatically when commits accumulate on `development` without a corresponding version bump.
3. The maintainer manually edits `package.json` to bump minor or major (semver decision lives with the human, never the agents).
4. `check-semantic-versioning.yml` blocks any PR into `main` whose `package.json` is not strictly ahead of the latest tag.

---

## 12. Persona to Issue to PR Pipeline

This is a zoom-in on the highest-leverage agent loop in the repo: turning fresh-user friction into shipped fixes.

```mermaid
flowchart LR
    subgraph friction["Friction discovery (Sundays)"]
        P1[beginner persona]
        P2[harsh-critic persona]
        P3[speed-runner persona]
        P4[enterprise persona]
        PL[(this run's persona logs\nartifacts persona-log-&lt;p&gt;-&lt;run_id&gt;,\ndownloaded to /tmp/persona-logs)]
        P1 --> PL
        P2 --> PL
        P3 --> PL
        P4 --> PL
    end

    subgraph triage["Triage (Sundays, immediately after personas)"]
        CR[curator]
        DEDUP[dedup against\n/tmp/all-issues.json + gh search]
        ISS[(GitHub Issues\nlabels: bug, documentation,\nenhancement, testing)]
        CL[(curator log\nartifact curator-log-&lt;run_id&gt;,\n90-day dedup audit trail)]
        PL --> CR
        CR --> DEDUP
        DEDUP --> ISS
        DEDUP --> CL
    end

    subgraph repair["Repair (Mon and Thu)"]
        FIND[coder-run find-issues\ncandidates minus claimed, capped 5]
        MATRIX[run-coder matrix\nmax-parallel: 1\none branch per issue]
        ISS --> FIND
        FIND --> MATRIX
        MATRIX --> PRS[(bot PRs to development)]
    end

    subgraph review["Review and merge"]
        AR[agent-review-pr.yml]
        MAINT[maintainer]
        PRS --> AR
        AR -->|approve| MAINT
        AR -->|request changes| MATRIX
        AR -.close.-> XX[noise pruned]
        MAINT --> DEV[(development branch)]
    end
```

Distinctive design points worth replicating:

- The curator never edits code; only the coder does. This separation makes the curator a cheap, high-judgment filter (80 turns of sonnet-grade reasoning) and the coder a focused, code-only worker.
- The coder cannot pick its own issue when running scheduled; the workflow file picks for it via `find-issues`. This eliminates a class of "agent wandered off" failures.
- `agent-ok` is a maintainer-controlled label that whitelists an issue for the coder even if its other labels are ambiguous.
- The dedup procedure in the curator and scout prompts (search `/tmp/all-issues.json` AND `gh search issues`, "when in doubt, comment, don't create") is non-negotiable and the agents are told to log their searches so duplicates are auditable.

---

## 13. Replication Recipe

If you wanted to clone this system into a different repository, here is the exact sequence. Each step is concrete and assumes you start from an empty repository.

### 13.1. One-time setup

1. **Create a GitHub App** for the repo (or org). Permissions: contents:write, pull-requests:write, issues:write, actions:write, id-token:write, metadata:read. Install on the target repository. Save the App ID and download the private key PEM.
2. **Store secrets** at repo level: `APP_PRIVATE_KEY`, `LLM_EXE_REVIEW_BOT_PRIVATE_KEY`, `CLAUDE_CODE_OAUTH_TOKEN`. If you want the digest, also `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `SMTP_USERNAME`, `MARKETING_EMAILS`. If you want `test-package.yml`, also the per-provider API keys.
3. **Store variables** at repo level: `APP_CLIENT_ID` (OAuth Client ID for main bot), `APP_BOT_USER_ID` (numeric GitHub user ID for `llm-exe-bot[bot]`; get it from `gh api /users/llm-exe-bot[bot] --jq .id`), `LLM_EXE_REVIEW_BOT_CLIENT_ID` (OAuth Client ID for review bot). If you want docs deploy: `AWS_ROLE_DEPLOY_ARN`, `AWS_REGION`, `AWS_S3_BUCKET`, `AWS_CLOUDFRONT_DISTRIBUTION_ID`.
4. **Pick two branches**: `development` (default) and `main`. Protect `main` so only the auto-merge workflow can write.
5. **Set the default branch to `development`** in repo settings.

### 13.2. Scaffold the files

Create the directory tree shown in Section 6. The key invariants:

- `scripts/agents/config.sh` must be executable (`chmod +x`).
- `scripts/agents/logs/<role>/` directories should be committed even when empty (use `.gitkeep`) so the agents have somewhere to write on the first run.
- Prompt files must use the literal substitution markers `$BRANCH`, `$LOG_FILE`, `$PR_NUMBER`, and `$PERSONA` so the `sed` step in each workflow can replace them. The curator prompt also needs `$PERSONA_LOGS` and `$PERSONA_LOG_COUNT`, which `render_curator_prompt` in `config.sh` fills in for both `personas-run.yml` and `maintain.sh`. Without them the curator never gets its logs.

### 13.3. Author the prompts

Each prompt has the same shape:

1. **Persona statement.** One paragraph that establishes the agent's voice and stakes ("You are the test agent..." / "You are the gatekeeper...").
2. **Scope block.** Explicit yes/no boundaries with directory globs. Agents that cross scope get their PRs closed by the reviewer.
3. **Pacing.** "A few items per run. You will run again." This prevents agents from spending the entire time budget on one task.
4. **Numbered steps.** End to end, every command spelled out. Include the `gh` commands verbatim so the agent does not invent flags.
5. **Output rules.** What to put in the PR title, what to put in the body, what label to apply, and which milestone to attach.
6. **Run Log section.** The agent must rewrite the Summary, Files Changed, and Next Steps in `$LOG_FILE`. This is the only required write outside the scope.

For task agents that open PRs, always end with:

```
git push -u origin $BRANCH
gh pr create --base development --title '...' --body '...'
```

### 13.4. Configure cron cadences thoughtfully

Stagger crons so no two agents fight for the same backlog gate window. The current cadence:

| Day (UTC) | 06:00 | 08:00 | 09:00 | 10:00 | 11:00 |
|-----------|-------|-------|-------|-------|-------|
| Sunday | personas + curator | vitals | | | |
| Monday | | coder, vitals | tester | | scout, digest |
| Tuesday | | vitals | | docs | |
| Wednesday | | vitals | | | |
| Thursday | | coder, vitals | tester | | |
| Friday | | vitals | | docs | |
| Saturday | | vitals | | | |

Note: `update-prs-with-development.yml` no longer has a cron schedule; it runs on dispatch only.

### 13.5. Wire the action

In every agent workflow, the call looks like this (use as a literal template):

```yaml
- name: Run agent
  uses: anthropics/claude-code-action@v1
  with:
    claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
    github_token: ${{ steps.bot-token.outputs.token }}
    display_report: "false"
    prompt: |
      Read the file /tmp/agent-prompt.txt for your full instructions. Follow them exactly.
    claude_args: |
      --allowedTools "<comma-separated tool list>"
      --max-turns <int>
      --model ${{ vars.ANTHROPIC_OPUS_LATEST || 'claude-opus-4-6' }}
```

For the reviewer, pass the dedicated review-bot token as `github_token` and also pass `allowed_bots: "<your-work-bot>[bot]"` so the action does not refuse to operate on bot-authored PRs.

### 13.6. Bake in the backlog gate

Every long-running agent workflow should share this gate job. The cap numbers (20 bot PRs, 40 open issues) are tunable but the structure should not change:

```yaml
gate:
  runs-on: ubuntu-latest
  outputs:
    proceed: ${{ steps.check.outputs.proceed }}
  steps:
    - uses: actions/create-github-app-token@v3
      id: bot-token
      with:
        client-id: ${{ vars.APP_CLIENT_ID }}
        private-key: ${{ secrets.APP_PRIVATE_KEY }}
    - id: check
      env:
        GH_TOKEN: ${{ steps.bot-token.outputs.token }}
      run: |
        if [ "${{ github.event_name }}" = "workflow_dispatch" ]; then
          echo "proceed=true" >> "$GITHUB_OUTPUT"; exit 0
        fi
        bot_prs=$(gh pr list --repo ${{ github.repository }} --state open --author "app/<your-bot>" --limit 200 --json number -q 'length')
        issues=$(gh issue list --repo ${{ github.repository }} --state open --limit 200 --json number -q 'length')
        if [ "$bot_prs" -gt 20 ] || [ "$issues" -gt 40 ]; then
          echo "proceed=false" >> "$GITHUB_OUTPUT"
        else
          echo "proceed=true" >> "$GITHUB_OUTPUT"
        fi
```

### 13.7. Test the system end to end

Order of manual verifications, from cheapest to most invasive:

1. Run `./scripts/maintain.sh docs` locally. Confirm a branch and log file are created, and that the log ends in `Status: completed` rather than `no-output` (a `no-output` stamp plus a `warn` line means the agent started and wrote nothing).
2. From the Actions tab, dispatch `agent-run.yml` with `agent: docs` and short `instructions`. Confirm a PR is opened by the bot.
3. Confirm `agent-review-pr.yml` fires automatically on that PR.
4. Merge the PR. Confirm `draft-main-pr.yml` updates the development to main draft.
5. Dispatch `personas-run.yml` with `count: 1`. Confirm one `persona-log-<persona>-<run_id>` artifact appears, the curator's notice reports `Persona findings logs available to curator: 1`, and a `curator-log-<run_id>` artifact appears on the same run.
6. Wait for the next Monday digest, or dispatch it manually. Confirm the email arrives.

### 13.8. Operating the system

| Operation | How |
|-----------|-----|
| Pause a single agent | Comment out its cron line in `agent-run.yml` (or `coder-run.yml` / `personas-run.yml`) and push to `development`. Manual dispatch still works. |
| Pause all agents | Lower the backlog caps to 0 in the gate job. Cron runs will skip; dispatch will still work for testing. |
| Replay a failed run | Dispatch the workflow with the same inputs. A task agent will read its previous log under Prior Runs and decide whether to retry; a `personas-run.yml` replay starts fresh. |
| Investigate a misbehaving agent | Read its latest log under `scripts/agents/logs/<role>/`. Cross-reference with the Actions run logs. Persona logs aren't committed, so download the run's `persona-log-<persona>-<run_id>` artifact instead (7-day retention); for the curator, download `curator-log-<run_id>` (90-day retention). |
| Update an agent's instructions permanently | Edit the prompt file under `scripts/agents/prompts/`. Changes take effect on the next scheduled or dispatched run. |
| Temporarily redirect a scheduled run | Use the `instructions` input on the next dispatch; it is appended verbatim as `## Additional Instructions from Maintainer` and overrides nothing but adds priority. |

---

## Appendix A: Variable substitution glossary

| Marker | Replaced by | Used in |
|--------|-------------|---------|
| `$BRANCH` | The branch created by `create_agent_branch` (e.g. `agent/coder/2026-05-14-issue-42`) | All task agent prompts (`docs`, `tester`, `coder`, `curator`) |
| `$LOG_FILE` | Absolute path to the run log (e.g. `scripts/agents/logs/coder/2026-05-14T11-15-48.md`) | All agent prompts |
| `$PR_NUMBER` | The PR number being reviewed | `reviewer.md` |
| `$PR_CONTEXT` | Context string describing whether the PR was opened by a bot agent or a human contributor (computed from the head_ref branch prefix) | `reviewer.md` |
| `$PERSONA` | Verbatim contents of `prompts/personas/<persona>.md` | `_persona.md` only |
| `$PERSONA_LOGS` | Directory holding this run's staged persona findings logs as `<persona>/<file>.md` (`/tmp/persona-logs` in CI, a `mktemp -d` locally) | `curator.md` only, via `render_curator_prompt` |
| `$PERSONA_LOG_COUNT` | How many `.md` files are staged under `$PERSONA_LOGS`, from `count_persona_logs` | `curator.md` only, via `render_curator_prompt` |

The substitution is a literal `sed` replace for most agents, not a templating engine. Do not put characters that conflict with `sed`'s delimiter in the values; the workflows use `|` as the delimiter for that reason. The reviewer workflow uses `perl -0pe` with environment variables instead of `sed` for multi-line safety.

## Appendix B: Reusable composite actions

`.github/actions/setup-node/action.yml`:
```yaml
name: "Setup Node.js environment"
description: "Setup Node.js environment"
runs:
  using: "composite"
  steps:
    - uses: actions/setup-node@v6
      with:
        node-version: 24.x
        cache: 'npm'
        registry-url: 'https://registry.npmjs.org'
```

`.github/actions/cache/action.yml`:
```yaml
name: 'Cache node modules'
description: 'Cache node_modules directory. npm global cache (~/.npm) is handled by actions/setup-node cache: npm.'
runs:
  using: 'composite'
  steps:
    - name: Cache node modules
      uses: actions/cache@v5
      with:
        path: node_modules
        key: ${{ runner.os }}-nodeModules-${{ matrix.node-version }}-${{ hashFiles('**/package.json') }}
        restore-keys: |
          ${{ runner.os }}-nodeModules-${{ matrix.node-version }}-
```

Note: `cache/action.yml` references `matrix.node-version`. It only makes sense when used inside a matrixed job (like `tests.yml`). Calling it from a non-matrix job results in an empty matrix variable and a cache key the runner accepts but that will not hit on subsequent runs. The `~/.npm` cache entry previously in this action has been removed; `actions/setup-node@v6` with `cache: 'npm'` now handles that, keying on `package-lock.json`.

## Appendix C: Why these choices

A handful of design decisions are easy to miss and expensive to relearn.

1. **Bot identity over default token.** The default `GITHUB_TOKEN` cannot trigger other workflows. The agent loop depends on the bot's PR firing `tests.yml` and `agent-review-pr.yml`. Without the App-minted token, the chain breaks silently.
2. **`max-parallel: 1` on coder matrix.** Branch creation in `create_agent_branch` is not concurrency-safe: it checks out `development`, pulls, then creates a new branch. Two coder legs in parallel would race on the working tree. Serializing the matrix is cheaper than restructuring the helper.
3. **Task agent logs committed to the repo.** They are the only durable cross-run memory. Workflow artifacts expire; a committed log survives a year later and is part of the prompt context for the next run. Persona logs are deliberately not committed: a persona log reaches the curator only as a 7-day artifact within the same run, so it can't be curated twice (#793). The curator log isn't committed either, but it is uploaded as a 90-day `curator-log-<run_id>` artifact so its dedup audit trail outlives the run without becoming prompt context.
4. **Backlog gate as a hard cap.** Without it, a stuck reviewer or a flood of persona findings can compound into hundreds of open bot artifacts. The gate makes the system self-quieting.
5. **Reviewer tool allowlist excludes Write and Edit.** The reviewer expresses verdicts through `gh` over Bash and nothing else. Removing `Write` and `Edit` makes it physically impossible for the reviewer to scope-creep into rewriting the PR it is supposed to evaluate.
6. **Curator does not read source code.** The curator's prompt explicitly forbids investigating source; it operates only on persona log files plus the issue list. This keeps the curator cheap and prevents it from inventing findings the personas did not actually hit.
7. **Personas write only log files; they do not file issues.** This is a separation-of-powers move. The curator gets a normalized, deduplicated view; the personas get to be candid (including wrong) without polluting the issue tracker.

End of document.
