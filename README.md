<div align="center">

<img src="apps/web/public/favicon.svg" width="72" alt="">

# AWSome

**Work with your local cloud from a console, not only the command line.**

AWSome is an open-source web console for AWS emulators. It runs on your own machine and refuses to connect to AWS.

[![CI](https://github.com/SynthelSoftware/AWSome/actions/workflows/ci.yml/badge.svg)](https://github.com/SynthelSoftware/AWSome/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-0f766e)](LICENSE)
[![npm](https://img.shields.io/npm/v/@synthelsoftware/awsome?color=0f766e)](https://www.npmjs.com/package/@synthelsoftware/awsome)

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

## Quick start

You need Docker: Docker Desktop, Colima or Docker Engine. Start it first.

**macOS, with Homebrew**

```
brew install synthelsoftware/tap/awsome
awsome
```

**Any system, with Node.js 22.18 or newer**

```
npx @synthelsoftware/awsome
```

`pnpm dlx` and `bunx` work the same way. To keep the `awsome` command, run
`npm install -g @synthelsoftware/awsome`.

This starts the emulator and opens http://localhost:3000. The first start downloads about 800 MB.
`awsome stop` stops the emulator and keeps its data, and `awsome --help` lists all options. When a newer
version exists, the menu with your name shows a dot and **Update**.

### From the source code

This needs Node.js 24 or newer.

```
git clone https://github.com/SynthelSoftware/AWSome.git
cd AWSome
npm ci
docker compose up -d
npm run dev
```

Open http://localhost:5173. If something does not work, run `npm run doctor`. To run the built version on
http://localhost:3000, use `npm run build` and then `npm start`. Stop the emulator with
`docker compose down`; add `-v` to delete its data too.

### What the emulator may do

`compose.yaml` mounts the Docker socket so Floci can run Lambda, EC2 and similar services in
containers. This gives the Floci container full control of your Docker engine.

- Run only code you trust in the emulator. Functions and instances can use everything Floci offers, and
  some Docker setups, such as Colima, also share your home folder.
- Websites cannot use the emulator: a small guard in front of port 4566 accepts only local names and
  pages. Floci's own console is turned off.
- There is no sign-in. Every program and every user of this computer can use AWSome and the emulator.

## Configuration

Flags win over environment variables, which win over `.env`, which wins over defaults.
In the source code, copy `.env.example` to `.env` to start. The installed command does not read `.env`.

| Variable                | Flag                      | Default                 |
| ----------------------- | ------------------------- | ----------------------- |
| `PORT`                  | `--port`                  | `3000`                  |
| `AWS_ENDPOINT_URL`      | `--endpoint`              | `http://localhost:4566` |
| `AWS_ACCESS_KEY_ID`     |                           | `test`                  |
| `AWS_SECRET_ACCESS_KEY` |                           | `test`                  |
| `AWS_REGION`            |                           | `us-east-1`             |
| `MAX_UPLOAD_BYTES`      | `--max-upload-bytes`      | `5368709120` (5 GiB)    |
|                         | `--allow-endpoint <host>` | none                    |

With npm scripts, pass flags after `--`, for example `npm run dev -- --port 3001`. `PORT` is the local API server;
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

The [development guide](docs/DEVELOPMENT.md) describes the folders, rules, commands and tests.

## Privacy

AWSome sends no usage data unless you turn it on in the settings. [Usage data](docs/TELEMETRY.md) lists
every field. To find updates, it asks GitHub or npm for the newest version.

## Known issues and support

- Known problems and limits are in the [roadmap](docs/ROADMAP.md) and the
  [support matrix](docs/SUPPORT_MATRIX.md).
- If something does not work in the source code, run `npm run doctor` first.
- For questions, problems and ideas,
  [open an issue](https://github.com/SynthelSoftware/AWSome/issues/new/choose).

## Contributing

Bug reports, ideas and pull requests are welcome. Start with the [contributing guide](CONTRIBUTING.md).
Report vulnerabilities [privately](SECURITY.md).

AWSome is maintained by [Synthel](https://github.com/SynthelSoftware). [Governance](GOVERNANCE.md) explains
how decisions are made.

## License

[Apache-2.0](LICENSE), © 2027 Synthel

Independent project. Not affiliated with, endorsed by or sponsored by Amazon Web Services. AWS and related marks are trademarks of Amazon.com, Inc. or its affiliates.
