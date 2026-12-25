# Repository Guidelines

## Project Structure

一问生枝 is an Electron learning workbench. Electron startup, window management, and preload code live in `electron/`. Use `src/core/` for model providers, sessions, storage, and other shared logic. The learning service, reader, rendering, and exports live in `src/engine/`. The desktop workbench lives in `src/desktop/`, and built-in prompt documents live in `src/prompts/`.

Tests live in `tests/`, application assets in `assets/`, and development and packaging helpers in `scripts/` and `windows/`. Follow `web/AGENTS.md` when editing the original web app.

## Build, Test, and Development Commands

Use Node.js 24 to match macOS and Windows CI. Run commands from the repository root.

- `npm ci` installs locked dependencies.
- `npm start` launches the Electron app.
- `npm run dev` serves the browser preview at `http://127.0.0.1:4186`.
- `npm test` runs the full `node:test` suite through `scripts/test.mjs`.
- `npm run check` checks JavaScript syntax across source, scripts, and tests.
- `npm run doctor` diagnoses local setup.
- `npm run dist:win` and `npm run dist:mac` build desktop packages into `release/`.

## Coding Style

Use two spaces for new indentation and match nearby formatting. Use camelCase for identifiers and kebab-case for filenames. Follow the existing `.mjs` convention for Node ES modules, `.cjs` for Electron entry points, and `.js` for browser scripts. The desktop project has no configured formatter or linter.

## Testing Guidelines

Use `node:test` and `node:assert/strict` in `tests/<feature>.test.mjs`. Name tests for observable behavior and cover regressions with synthetic data, mock model responses, temporary directories, and dynamic ports. Run `node --test tests/provider.test.mjs` for a focused check and `npm test` for the full suite; on Windows the runner adds `--experimental-test-isolation=none` to avoid lost test events. No coverage threshold is configured. Set `VIBE_STUDIO_DATA` to an isolated directory for manual tests.

## Commits and Pull Requests

Use short, imperative English subjects such as `Fix reader restoration`. Recent history also uses occasional prefixes such as `ui:`. Target `main`. Explain the change, link relevant issues, list checks run and known limitations, and attach redacted screenshots for UI changes.

## Data and Compatibility

Keep `vibe-learning-desktop`, `org.vibelearning.studio`, and `CognitiveStudio` stable for packaging and data compatibility. Keep API keys, private documents, and real learning records out of commits and test fixtures.
