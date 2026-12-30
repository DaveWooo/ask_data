<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## AskData Project Rules

- **Default Port**: Keep `dev` and `start` configured on port **`8086`** (`next dev --port 8086`, `next start --port 8086`).
- **Mandatory Unit Tests**: Every new feature or code change must include Vitest unit tests under `src/__tests__/` and pass `pnpm test` before committing.
- **README Changelog**: Document every implemented feature batch in the root `README.md` under `## 功能实现记录（Feature Changelog）`.

