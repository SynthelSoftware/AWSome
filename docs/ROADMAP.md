# Roadmap

## Session state

Updated: 2027-01-01

- **Approved phase:** 1 (S3), built and awaiting review. Phase 2 is not approved.
- **Completed:** Phases 0A, 0B and 1, except the code of conduct.
- **In progress:** nothing.
- **Failed tests:** none. 90 unit, 14 integration and 29 browser tests pass, and the smoke test passes.
  5 PowerShell quoting tests are skipped on machines without PowerShell.
- **Not verified:**
  - CI has never run because nothing is pushed, so Windows and Linux are untested.
  - The S3 pages follow the public AWS documentation. They have not been compared with the real console.
  - CLI commands: names and options match the AWS CLI reference, and Bash quoting is tested, but they
    have not been run with the AWS CLI.
- **Known issues:**
  - typescript-eslint 8.79.0 supports TypeScript below 6.1, so TypeScript is held at 6.0.3, not 7.
  - Cloudscape makes the first load large: about 365 kB of JS and 223 kB of CSS, gzipped.
  - Floci runs as a non-root user and may be denied the Docker socket. S3 does not need the socket;
    Docker-backed services such as EC2, Lambda and RDS do.
  - `compose.yaml` publishes only port 4566. RDS endpoints (7001-7099) need more ports in Phase 7.
- **Decisions:**
  - Public home is the company GitHub organization, https://github.com/SynthelSoftware (decided
    2027-01-01). Creating the repository, pushing and publishing each still need separate approval.
  - Hosts named with `--allow-endpoint` must still resolve to a private or loopback address.
  - The bucket list selects one bucket at a time, like AWS.
  - Browser tests use installed Google Chrome. Playwright's own browser does not support macOS 13.
  - Objects sort only once all of them are loaded, because S3 itself returns them by name only.
  - Object ownership, ACLs, object lock and replication are outside the Phase 1 list and not offered.
  - Existing lifecycle rules are edited as JSON. The form creates prefix rules with common actions.
  - Node.js runs the server's TypeScript directly, so the server has no build step yet.
- **Next action:** user reviews Phase 1, then approves Phase 2 (IAM).

## Phase 0A: Foundation

Stop for review afterwards.

- [x] AGENTS.md and roadmap
- [x] Floci `compose.yaml`, pinned
- [x] Git repository, `.gitignore`, `.gitattributes`, LICENSE
- [x] npm workspaces, strict TypeScript, ESLint, Prettier
- [x] `packages/shared`: project identity and API types
- [x] Environment and CLI configuration with startup validation, `.env.example`
- [x] Endpoint guard: loopback, `--allow-endpoint`, AWS domain rejection, connection-time check
- [x] Hono server: Host, Origin and CSRF checks, body limits, error normalization
- [x] Port conflict handling
- [x] Floci adapter (one file) and connection status endpoint
- [x] Console shell: top navigation, search, region, theme, home, footer
- [x] Connection status UI with unreachable state and retry
- [x] Unit tests
- [x] Basic CI on macOS, Windows and Linux
- [x] README with the required disclaimer

## Phase 0B: First vertical slice

Stop for review afterwards.

- [ ] Compare the S3 pages with reference screenshots (user chose to build from AWS documentation)
- [x] Operation registry, requiring a region with every request
- [x] AWS SDK error normalization
- [x] Services menu, recently visited and favourite services
- [x] S3 bucket list, create and delete: server API and integration tests against Floci
- [x] S3 bucket list, create and delete: pages
- [x] Playwright tests and automated accessibility check for those pages
- [x] Capability endpoint
- [x] Doctor command
- [x] Production single-process serving
- [x] Startup smoke tests
- [x] CONTRIBUTING, SECURITY, CHANGELOG, issue and pull request templates
- [ ] CODE_OF_CONDUCT (needs a contact address)
- [x] ADRs for costly-to-reverse decisions
- [x] Performance baseline

## Phase 1: S3

- [x] Bucket list.
- [x] Bucket creation.
- [x] Bucket detail.
- [x] Bucket deletion.
- [x] Object list.
- [x] Folder navigation.
- [x] Upload.
- [x] Download.
- [x] Pagination.
- [x] Object deletion.
- [x] Versioning.
- [x] Bucket policy.
- [x] CORS.
- [x] Lifecycle.
- [x] Encryption.
- [x] Block Public Access.
- [x] Empty bucket.
- [x] Tagging where supported.
- [x] CLI commands.
- [x] Integration tests.
- [x] Playwright workflows.
- [x] Performance report.

Stop for review afterwards.

## Phase 2: IAM

- [ ] Users.
- [ ] Groups.
- [ ] Roles.
- [ ] Policies.
- [ ] Access keys.
- [ ] Trust policies.
- [ ] JSON editor.
- [ ] Policy validation.
- [ ] Tags.
- [ ] Integration tests.
- [ ] Playwright workflows.
- [ ] Performance report.

Stop for review afterwards.

**First public release follows Phase 2 (needs separate approval).**

## Phase 3: VPC

- [ ] VPCs.
- [ ] Subnets.
- [ ] Route tables.
- [ ] Internet gateways.
- [ ] NAT gateways.
- [ ] Security groups.
- [ ] Network ACLs.
- [ ] Resource relationships.
- [ ] Integration tests.
- [ ] Playwright workflows.
- [ ] Performance report.

Stop for review afterwards.

## Phase 4: EC2

- [ ] Launch wizard.
- [ ] Instance list.
- [ ] Instance details.
- [ ] Instance states.
- [ ] Key pairs.
- [ ] AMIs.
- [ ] Volumes.
- [ ] Snapshots.
- [ ] Elastic IPs.
- [ ] User data.
- [ ] Integration tests.
- [ ] Playwright workflows.
- [ ] Performance report.

Stop for review afterwards.

## Phase 5: Lambda and CloudWatch Logs

- [ ] Functions.
- [ ] Function creation.
- [ ] Code editor.
- [ ] Deployment.
- [ ] Test events.
- [ ] Environment variables.
- [ ] Triggers.
- [ ] Execution configuration.
- [ ] CloudWatch log groups.
- [ ] Log streams.
- [ ] Log events.
- [ ] Integration tests.
- [ ] Playwright workflows.
- [ ] Performance report.

Stop for review afterwards.

## Phase 6: DynamoDB, SQS and SNS

- [ ] DynamoDB tables.
- [ ] Items.
- [ ] Indexes.
- [ ] Table configuration.
- [ ] SQS queues.
- [ ] Queue configuration.
- [ ] Messages.
- [ ] SNS topics.
- [ ] Subscriptions.
- [ ] Publishing.
- [ ] Integration tests.
- [ ] Playwright workflows.
- [ ] Performance report.

Stop for review afterwards.

## Phase 7: RDS, API Gateway and CloudFormation

- [ ] RDS instances.
- [ ] Database configuration.
- [ ] API Gateway APIs.
- [ ] Resources and routes.
- [ ] Integrations.
- [ ] Stages.
- [ ] CloudFormation stacks.
- [ ] Templates.
- [ ] Stack events.
- [ ] Integration tests.
- [ ] Playwright workflows.
- [ ] Performance report.

Stop for review afterwards.

## Phase 8: Additional services

- [ ] EventBridge.
- [ ] Step Functions.
- [ ] Secrets Manager.
- [ ] Parameter Store.
- [ ] ECS.
- [ ] ECR.
- [ ] Capability verification.
- [ ] Integration tests.
- [ ] Playwright workflows.
- [ ] Performance report.

Stop for review afterwards.
