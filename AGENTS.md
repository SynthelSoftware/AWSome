# AWSome: agent and contributor guide

An unofficial local console for AWS emulators.

## Start of every session

1. Read this file and [docs/ROADMAP.md](docs/ROADMAP.md): current approved phase, known issues, next action.
2. Check the Git branch and working tree, then inspect existing code. Never recreate existing work.
3. Read any relevant ADR in `docs/decisions/`.

Work only on the approved phase. Stop at the end of each phase and wait for explicit approval.

## Hard rules

- No mock data, fake success messages, dead buttons or simulated emulator features.
- Never claim something works without running it. State what is unverified.
- Never change the stack, skip verification or downgrade functionality silently. Ask.
- Never push, publish or release without permission.
- Strict TypeScript, no `any` without a documented reason.
- Small Conventional Commits.
- New dependency: justify in one line; check maintenance, license (Apache-2.0 compatible) and
  platforms. No compilation during install.
- Never include AWS logos, icons, console code, screenshots or copied documentation.
  Reference screenshots go in the gitignored `/reference` folder.
- Build pages from the public AWS documentation. Use reference screenshots when the user provides them.
- Never invent AWS defaults. Check the official documentation.

## Stack

Node.js LTS, npm workspaces, TypeScript.
Web: React, Vite, React Router, TanStack Query, Cloudscape, CodeMirror (JSON and code editing).
Server: Hono, AWS SDK for JavaScript v3, Zod.
Quality: Vitest, Playwright, ESLint, Prettier.
TypeScript stays on 6.0.x until typescript-eslint supports 7.

## Architecture

Browser → local Node.js server → AWS-compatible endpoint. The browser never contacts the emulator
and never receives credentials.

- `apps/web`: console UI. Services are lazy-loaded from `src/services/<service>/`.
- `apps/server`: Hono API, operation registry, endpoint guard, and the Floci adapter as one file.
  Operations live in `src/services/<service>/`.
- `packages/shared`: project identity, API types, and Zod schemas used by both apps.

Do not create more packages until a second backend exists.

- `POST /api/:service/:operation` runs only operations in the explicit registry. Each entry has its
  SDK command, input schema, read/write class, support status, pagination, timeout and error policy.
- `GET /api/system/capabilities` reports support verified by tests. The UI disables
  unsupported controls and explains why.
- S3 upload and download use dedicated streaming routes. Never buffer whole objects.
- Emulator-specific behaviour stays in the adapter.
- All errors are normalized: code, message, request ID, service, operation, retryable.
- Never automatically retry writes.
- The region comes from the UI selector on every request. `AWS_REGION` is only its initial value.
- Production: one Node.js process serves the API and the built frontend.

## Security

- Endpoint: loopback only by default; other hosts need `--allow-endpoint`. Always reject AWS
  domains. Check the resolved address at connection time, not only the hostname. Never follow redirects.
- Bind to `127.0.0.1`. Validate Host and Origin. Protect writes against CSRF. Limit body sizes.
- Never read `~/.aws` or use the SDK default credential chain.
- The emulator's port is published only through `scripts/guard.ts`, which keeps websites out.
- Never log or return credentials. Sanitize errors before returning them.
- Validate all input with Zod on the server. Never render API responses as HTML.

## Cross-platform

Must work on macOS, Windows and Linux, x64 and ARM64. No shell scripts, Makefiles or PowerShell:
tooling is npm scripts plus Node.js/TypeScript. Use `node:path` and `node:os`. Match filename casing
in imports. Use LF line endings. Never assume Docker Desktop.

## UI standards

Use Cloudscape components with original branding. Lists, details, forms, deletes,
polling and errors behave the same in every service, and every page passes the accessibility checks.

## Commands

Available now:

- `docker compose up -d`: start Floci on `127.0.0.1:4566`
- `docker compose down`: stop it (add `-v` to also delete its data)

- `npm run dev`: API on port 3000 and web app on http://localhost:5173
- `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`
- `npm run test:integration`: needs Floci running
- `npm run test:e2e`: browser tests, needs a build, Floci and installed Google Chrome
- `npm run test:smoke`: production startup check, needs `npm run build` first
- `npm start`: production mode, API and built web app on http://localhost:3000
- `npm run doctor`: diagnose setup problems
- `npm run format`: fix formatting

Add new commands here once they exist and have been run.

## Finishing work

1. Run typecheck, lint, unit tests and build, plus relevant integration and Playwright tests
   against the running emulator.
2. Update `docs/SUPPORT_MATRIX.md` from test results and `docs/ROADMAP.md` with progress, failures
   and the next action.
3. At the end of a phase, report what was done, checked and left out, then stop.
