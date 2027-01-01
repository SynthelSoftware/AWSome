<div align="center">

<img src="apps/web/public/favicon.svg" width="72" alt="">

# AWSome

**Work with your local cloud from a console, not only the command line.**

AWSome is an open-source web console for AWS emulators. It runs on your own machine and refuses to connect to AWS.

[![CI](https://github.com/SynthelSoftware/AWSome/actions/workflows/ci.yml/badge.svg)](https://github.com/SynthelSoftware/AWSome/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-0f766e)](LICENSE)
[![Node.js 24+](https://img.shields.io/badge/node-24%2B-0f766e)](package.json)

[Quick start](#quick-start) · [Roadmap](docs/ROADMAP.md) · [Supported operations](docs/SUPPORT_MATRIX.md) · [Contributing](CONTRIBUTING.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/console-dark.png">
  <img src="docs/console.png" alt="The resource map of a VPC in AWSome, with the route table, internet access and network ACL of each subnet">
</picture>

</div>

## What you can do

| Service                    | In the console                                                                                                                                        |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **S3**                     | Browse buckets and folders, upload and download files, restore versions, and edit tags, encryption, public access, policies, CORS and lifecycle rules |
| **IAM**                    | Manage users, groups, roles, access keys and policies, with a check that explains mistakes in a policy                                                |
| **VPC**                    | Build subnets, route tables, gateways, security groups and network ACLs, and see how they connect in a resource map                                   |
| **EC2**                    | Launch, stop, resize and terminate instances, and manage images, volumes, snapshots and key pairs                                                     |
| **Elastic Load Balancing** | Create Application Load Balancers with listeners, rules and target groups, and open them in your browser                                              |
| **Auto Scaling**           | Keep a number of instances running from versioned launch templates                                                                                    |
| **Lambda**                 | Create functions, edit their code in the browser, run them with test events and connect queues and streams                                            |
| **CloudWatch**             | Search logs, draw metrics and set alarms                                                                                                              |
| **DynamoDB**               | Create tables and indexes, scan, query and edit items                                                                                                 |
| **SQS**                    | Create queues, send and receive messages, set dead-letter queues                                                                                      |
| **SNS**                    | Create topics, subscribe queues and functions, publish messages                                                                                       |
| **RDS**                    | Create, change, stop and delete databases, and restore them from snapshots                                                                            |
| **API Gateway**            | Build REST and HTTP APIs, deploy them to stages and open their addresses                                                                              |
| **CloudFormation**         | Create, update and delete stacks from a template, and follow their events                                                                             |

See the [support list](docs/SUPPORT_MATRIX.md) for every operation and its limits.

AWSome is in early development. The reference emulator is [Floci](https://github.com/floci-io/floci).

## Why AWSome

- **Learn the CLI as you click.** Forms and confirmation dialogs show the AWS CLI command for the change you are about to make.
- **See what a deletion takes with it.** Deleting a VPC or an IAM user lists every step before anything is removed.
- **Keep your real account out of it.** AWS domains are always refused, `~/.aws` is never read, and credentials never reach the browser.
- **Trust the support list.** An operation is marked as supported only after a test has run it against the emulator.

## Requirements

- Node.js 24 or newer, with npm
- A Docker-compatible engine that runs Linux containers: Docker Desktop, Colima or Docker Engine

## Quick start

The commands are the same on macOS, Windows and Linux. Start your Docker engine first
(with Colima: `colima start`).

```
git clone https://github.com/SynthelSoftware/AWSome.git
cd AWSome
npm ci
docker compose up -d
npm run dev
```

Open http://localhost:5173. If something does not work, run `npm run doctor`.

To run the built version as one process on http://localhost:3000, use `npm run build` and then
`npm start`.

When a newer version exists, the menu with your name shows a dot and **Update**. To find out, AWSome runs
`git fetch` at most once an hour. Started with `npm run dev`, it checks and updates only Floci; get new
code with `git pull` and `npm ci`.

Stop the emulator with `docker compose down`; add `-v` to delete its data too.

`compose.yaml` mounts the Docker socket so Floci can run Lambda, EC2 and similar services in
containers. This gives the Floci container full control of your Docker engine.

- Run only code you trust in the emulator. Functions and instances can use everything Floci offers, and
  some Docker setups, such as Colima, also share your home folder.
- Websites cannot use the emulator: a small guard in front of port 4566 accepts only local names and
  pages. Floci's own console is turned off.
- There is no sign-in. Every program and every user of this computer can use AWSome and the emulator.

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

Read [the contributing guide](CONTRIBUTING.md) first. Verified operations are listed in the
[support matrix](docs/SUPPORT_MATRIX.md).

## Contributing

Bug reports, ideas and pull requests are welcome. Start with the [contributing guide](CONTRIBUTING.md).
Report vulnerabilities [privately](SECURITY.md).

## License

[Apache-2.0](LICENSE), © 2027 Synthel

Independent project. Not affiliated with, endorsed by or sponsored by Amazon Web Services. AWS and related marks are trademarks of Amazon.com, Inc. or its affiliates.
