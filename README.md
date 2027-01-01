# AWSome

An unofficial local console for AWS emulators.

> Independent project. Not affiliated with, endorsed by or sponsored by Amazon Web Services. AWS and related marks are trademarks of Amazon.com, Inc. or its affiliates.

![A bucket's objects in AWSome](docs/console.png)

**Early development.** With [Floci](https://github.com/floci-io/floci) as the emulator, you can manage
S3: buckets, folders, uploads and downloads, versions, tags, encryption, public access, policies, CORS
and lifecycle rules; IAM: users, groups, roles, policies and access keys; and VPC: subnets, route
tables, gateways, security groups and network ACLs. Other services are not
available yet. See the [roadmap](docs/ROADMAP.md).

## Requirements

- Node.js 24 or newer, with npm
- A Docker-compatible engine that runs Linux containers: Docker Desktop, Colima or Docker Engine

## Quick start

The commands are the same on macOS, Windows and Linux. Start your Docker engine first
(with Colima: `colima start`).

```
npm ci
docker compose up -d
npm run dev
```

Open http://localhost:5173. If something does not work, run `npm run doctor`.

To run the built version as one process on http://localhost:3000, use `npm run build` and then
`npm start`.

Stop the emulator with `docker compose down`; add `-v` to delete its data too.

`compose.yaml` mounts the Docker socket so Floci can run Lambda, EC2 and similar services in
containers. This gives the Floci container full control of your Docker engine.

## Configuration

Flags win over environment variables, which win over `.env`, which wins over defaults.
Copy `.env.example` to `.env` to start.

| Variable                | Flag                      | Default                 |
| ----------------------- | ------------------------- | ----------------------- |
| `PORT`                  | `--port`                  | `3000`                  |
| `AWS_ENDPOINT_URL`      | `--endpoint`              | `http://localhost:4566` |
| `AWS_ACCESS_KEY_ID`     |                           | `test`                  |
| `AWS_SECRET_ACCESS_KEY` |                           | `test`                  |
| `AWS_REGION`            |                           | `us-east-1`             |
| `MAX_UPLOAD_BYTES`      | `--max-upload-bytes`      | `5368709120` (5 GiB)    |
|                         | `--allow-endpoint <host>` | none                    |

Pass flags after `--`, for example `npm run dev -- --port 3001`. `PORT` is the local API server;
the development page is always on port 5173.

### Which endpoints are allowed

- Loopback addresses work by default.
- Any other host must be named with `--allow-endpoint`, and must resolve to a private or loopback
  address. Public addresses and the cloud metadata address are refused.
- AWS domains are always refused.
- Addresses are checked each time a connection opens, and redirects are never followed.

Limitation: a host you allow is trusted completely, so name only machines you control.

## Architecture

Browser → local Node.js server → emulator. The browser never contacts the emulator and never
receives credentials. AWSome never reads `~/.aws`.

- `apps/web`: React console
- `apps/server`: Hono API server
- `packages/shared`: branding and API types

## Development

| Command                    | Does                                                  |
| -------------------------- | ----------------------------------------------------- |
| `npm run dev`              | Starts the API and web app                            |
| `npm test`                 | Unit tests                                            |
| `npm run typecheck`        | TypeScript checks                                     |
| `npm run lint`             | ESLint and formatting check                           |
| `npm run format`           | Fixes formatting                                      |
| `npm run test:integration` | Tests against a running Floci                         |
| `npm run test:smoke`       | Checks that the built app starts                      |
| `npm run test:e2e`         | Browser tests; needs a build, Floci and Google Chrome |
| `npm start`                | Runs the built app                                    |
| `npm run doctor`           | Diagnoses setup problems                              |
| `npm run build`            | Builds the web app                                    |

Read [AGENTS.md](AGENTS.md) before contributing. Verified operations are listed in the
[support matrix](docs/SUPPORT_MATRIX.md).

## Contributors

- [@saarv3sh7](https://github.com/saarv3sh7)

## License

[Apache-2.0](LICENSE)
