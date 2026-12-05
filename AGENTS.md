# Repository Guidelines

## Project Structure

The product is 一问生枝｜探索式学习工作台. The desktop app is named 一问生枝.

- `electron/` contains the Electron main process, preload bridge, and window lifecycle.
- `src/engine/` contains the local learning service and shared pages. `src/desktop/` contains the desktop workbench. `src/core/` contains DSH session and model integration, storage, and file processing. Tutor prompts live in `src/prompts/`.
- `tests/` contains automated checks. `assets/` contains application icons. `scripts/` and `windows/` contain development and packaging commands. For the original web app, follow [`web/AGENTS.md`](web/AGENTS.md).

## Build, Test, and Development

Use Node.js 24, as CI does. From the repository root, run the following commands.

- `npm ci` installs locked dependencies. `npm start` opens Electron.
- `npm run dev` serves a browser preview at `http://127.0.0.1:4186` by default.
- `npm run doctor` checks the local setup. `npm run check` validates JavaScript syntax.
- `npm test` runs the full suite. `npm run dist:win` and `npm run dist:mac` build platform packages in `release/`.

## Coding Style

Match the surrounding file. Use two-space indentation for new blocks, camelCase identifiers, and kebab-case module names. Use `.mjs` for Node ES modules, `.cjs` for Electron CommonJS entry points, and `.js` for browser scripts. Keep formatting changes scoped to the code you touch.

## Testing and Data Safety

Write `tests/*.test.mjs` with `node:test` and `node:assert/strict`. Run one file with `node --test tests/dsh-context.test.mjs`. Cover changed behavior with synthetic fixtures, mock model responses, and isolated data directories. Set `VIBE_STUDIO_DATA` to a temporary directory for manual desktop tests. Keep API keys, private materials, and real learning records out of commits, screenshots, and logs.

## Commits and Pull Requests

Use short, imperative commit subjects, such as `Add conversation history actions`. Open PRs against `main`. Explain the change, link relevant issues, report checks and unverified cases, and attach redacted screenshots for UI changes. Review CI results for macOS and Windows.

## Desktop Compatibility and Delivery

Preserve `vibe-learning-desktop`, `org.vibelearning.studio`, and `CognitiveStudio` for existing installations. For local macOS delivery, verify the build and run `npm run install:mac` to replace and open the app. `npm run update:mac` combines packaging and installation. Keep one official copy in Applications. Move the old copy to Trash and leave Trash contents in place. Preserve learning records and model settings. See the [macOS delivery rules](.cursor/rules/mac-release.mdc).

The desktop close prompt offers tray minimization, exit, and cancel. A checked “记住我的选择” choice is stored in the user data directory; the tray menu's “恢复关闭提示” clears it. Keep this preference separate from learning records and model credentials.
