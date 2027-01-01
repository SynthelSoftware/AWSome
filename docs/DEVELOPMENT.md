# Development guide

## Rules

- No mock data, fake success messages, dead buttons or simulated emulator features.
- Say that something works only after running it. State what is unverified.
- Strict TypeScript, no `any` without a documented reason. TypeScript stays on 6.0.x until
  typescript-eslint supports 7.
- A new dependency needs a reason, active maintenance, a license compatible with Apache-2.0 and support
  for every platform. Nothing may compile during installation.
- Build pages from the public AWS documentation, and never invent AWS defaults. Never include AWS logos,
  icons, console code, screenshots or copied documentation.
- Everything must work on macOS, Windows and Linux, on x64 and ARM64. No shell scripts or Makefiles:
  tooling is npm scripts and Node.js. Use `node:path` and `node:os`, LF line endings and exact file
  name casing. Do not assume Docker Desktop.

## Layout

| Folder            | Content                                                                              |
| ----------------- | ------------------------------------------------------------------------------------ |
| `apps/web`        | Console UI. Services load on first use from `src/services/<service>/`                |
| `apps/server`     | Local API, operation registry, endpoint guard. Operations in `src/services/`         |
| `packages/shared` | API types and Zod schemas that both apps use                                         |
| `tests`           | Mirrors the source: `server`, `web`, `shared`, `scripts`, and `e2e` and `smoke`      |
| `scripts`         | Development tools, and the guard in front of the emulator                            |
| `docs`            | This guide, roadmap, support matrix, audit report, and decisions in `docs/decisions` |

## Architecture

The browser talks only to the local Node.js server, which talks to the emulator. The browser never
receives credentials.

- `POST /api/:service/:operation` runs only operations of the registry. Each has an input schema, a read
  or write class, a support status, a timeout and an error policy.
- S3 uploads and downloads have their own streaming routes. Whole objects are never held in memory.
- All errors have the same form. Writes are never repeated automatically.
- Emulator-specific behavior stays in the adapter.
- Usage data is off until a user turns it on, and only `apps/server/src/telemetry.ts` sends it. A new field
  needs a strict rule there and a line in [the list](TELEMETRY.md).
- In production one Node.js process serves the API and the built web app.

Security rules are in [decision 2](decisions/0002-local-security-model.md) and
[decision 4](decisions/0004-emulator-guard.md). Never log or return credentials, never read `~/.aws`, and
validate all input on the server.

## Commands

| Command                             | Purpose                                                                              |
| ----------------------------------- | ------------------------------------------------------------------------------------ |
| `docker compose up -d`              | Start the emulator. `docker compose down` stops it                                   |
| `npm run dev`                       | API on port 3000 and the web app on http://localhost:5173                            |
| `npm run build`, `npm start`        | Production mode on http://localhost:3000                                             |
| `npm run typecheck`, `npm run lint` | Static checks. `npm run format` fixes formatting                                     |
| `npm test`                          | Unit tests                                                                           |
| `npm run test:integration`          | Against the running emulator                                                         |
| `npm run test:e2e`                  | Browser tests. Needs a build, the emulator and Google Chrome                         |
| `npm run test:smoke`                | Production startup. Needs a build                                                    |
| `npm run package`                   | Builds the package for npm and Homebrew in `dist`                                    |
| `npm run test:package`              | Installs that package and starts it. Add `-- npm --emulator` to include the emulator |
| `npm run test:update`               | Updates a temporary copy of the last commit from start to finish                     |
| `npm run doctor`                    | Finds setup problems                                                                 |

Do not run the integration and browser tests at the same time.
