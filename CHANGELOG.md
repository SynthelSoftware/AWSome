# Changelog

All notable changes are listed here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- AWSome asks before it shares anonymous usage data, and shares nothing unless you agree. Users of 0.2.0 are
  asked as well, and nothing more is sent until they answer.

## [0.2.0] - 2027-01-02

### Added

- AWSome now shares anonymous usage data with Synthel. It is on by default, you are told at the first start,
  and you can turn it off there or with `DO_NOT_TRACK=1`. See [docs/TELEMETRY.md](docs/TELEMETRY.md).

## [0.1.0] - 2027-01-01

First release. It is an early version: the security review was done by its own author, and browsers other
than Chrome were not tested.

### Added

- Console shell with region selector, search, themes and live emulator status.
- S3: buckets, objects, folders, streaming uploads and downloads, versions, tags, encryption,
  public access, policies, CORS and lifecycle rules, with AWS CLI equivalents.
- IAM: users, groups, roles, managed and inline policies, policy versions, trust policies, access keys
  and tags, with a check that explains mistakes in policies.
- VPC: VPCs with a resource map, subnets, route tables, internet and NAT gateways, Elastic IP
  addresses, security groups and network ACLs.
- EC2 and EBS: instances, images, volumes, snapshots and key pairs.
- Elastic Load Balancing and Auto Scaling: Application Load Balancers, target groups, launch templates
  and Auto Scaling groups.
- Lambda and CloudWatch: functions with a code editor, tests and triggers, and logs, metrics and alarms.
- DynamoDB, SQS and SNS: tables and items, queues and messages, topics and subscriptions.
- RDS, API Gateway and CloudFormation: databases and snapshots, REST and HTTP APIs, and stacks.
- Updates of AWSome and Floci from the account menu, shown only when there are some.
- All 34 standard AWS Regions, with the local time of each.
- One package for npm, pnpm, Yarn, Bun and Homebrew, whose command starts everything.
- Services menu, favorites and recently visited services.
- Capability report, `npm run doctor` and single-process production mode.

### Fixed

- An update starts every container that the new version brings.
- A page whose files got lost on the way, such as during a network change, loads again by itself.
- The AWS CLI command for launching EC2 instances uses an option that the AWS CLI accepts.

### Security

- Websites can no longer reach the emulator, links to function code cannot lead to another
  server, and hidden CloudFormation values stay out of CLI commands. Run `docker compose up -d` once.
