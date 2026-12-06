# Repository Guidelines

## Project Structure & Module Organization

This repository contains 一问生枝｜探索式学习工作台, an Electron learning application.

- `electron/`: main process, preload bridge, window chrome/layout, shutdown handling.
- `src/core/`: model providers, sessions, storage, file parsing, credentials, tasks.
- `src/engine/`: local learning service, discussion pages, prompts, rendering, export.
- `src/desktop/`: desktop workbench pages and shared browser scripts/styles.
- `src/prompts/`: tutor, role, moderator, summary, and discipline prompt documents.
- `tests/`, `assets/`, `scripts/`, `windows/`: automated checks, icons, development/packaging scripts, and Windows helpers.
- `web/`: original web application; follow `web/AGENTS.md` when working there.

Keep `vibe-learning-desktop`, `org.vibelearning.studio`, and `CognitiveStudio` stable.

## Build, Test, and Development Commands

Use Node.js 24, matching CI. From the repository root:

- `npm ci` — install locked dependencies.
- `npm start` — launch Electron.
- `npm run dev` — serve the browser preview at `http://127.0.0.1:4186`.
- `npm run doctor` — diagnose the local environment.
- `npm run check` — syntax-check source, Electron, scripts, and tests.
- `npm test` — run every `tests/*.test.mjs` file.
- `node --test tests/provider.test.mjs` — run one test file.
- `npm run dist:mac` / `npm run dist:win` — build packages in `release/`.

## Coding Style & Naming Conventions

Match the surrounding file; several modules intentionally use compact single-line statements. Prefer two-space indentation for expanded blocks, camelCase identifiers, and kebab-case filenames. Use `.mjs` for Node ES modules, `.cjs` for Electron entry points, and `.js` for browser scripts. No formatter or linter is configured, so keep diffs focused and run `npm run check` after edits.

## Testing Guidelines

Write tests with `node:test` and `node:assert/strict`. Name files `tests/<feature>.test.mjs` and describe observable behavior in the test title. Use synthetic fixtures, mock model responses, dynamic ports, and temporary directories. For manual desktop tests, set `VIBE_STUDIO_DATA` to an isolated path; never modify real learning records.

## Commit & Pull Request Guidelines

Use concise, imperative English subjects, such as `Add built-in discipline prompts for discussions`; occasional scoped prefixes like `ui:` are acceptable. Open pull requests against `main`. Include the change summary, linked issues, commands run, known gaps, and redacted screenshots for UI changes. Report macOS and Windows CI results when relevant.

## Security & Desktop Delivery

Never commit API keys, private materials, screenshots containing personal data, or real learning records. Default data lives under `%APPDATA%\CognitiveStudio\learning-data`. For macOS delivery, verify checks and run `npm run install:mac` or `npm run update:mac`; keep one official copy in Applications, preserve learning data and model settings, and follow `.cursor/rules/mac-release.mdc`.
