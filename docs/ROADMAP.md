# Roadmap

## Session state

Updated: 2027-01-02

- **Approved phases:** 4 to 8, in order, with a report after each.
- **Completed:** Phases 0A, 0B, 1, 2, 3, 4, 5, 6, 7 and 8.
- **Next action:** release the question about usage data. Still open: an independent security review.
- **Failed tests:** none. 222 unit, 50 integration and 104 browser tests pass, and so do the startup, update and package tests.
  5 PowerShell quoting tests are skipped on machines without PowerShell.
- **Not verified:**
  - All service pages follow the public AWS documentation. They have not been compared with the real
    console.
  - CLI commands: AWS CLI 2.44.11 accepts all 305 that the browser tests produced, for 257 operations. Their
    results were not compared with those of AWSome.
  - Floci can enforce IAM policies and security groups, but only when told to. Neither is tested.
  - NAT gateway states other than available: Floci creates and deletes them at once.
- **Known issues:**
  - typescript-eslint 8.79.0 supports TypeScript below 6.1, so TypeScript is held at 6.0.3, not 7.
  - Cloudscape makes the first load large: about 449 kB of JS and 233 kB of CSS, gzipped.
  - The EC2 SDK client is large. It loads on first use: the idle server needs about 131 MB, and 196 MB
    once EC2 or VPC was opened.
  - Floci runs as a non-root user and may be denied the Docker socket. S3 does not need the socket;
    Docker-backed services such as EC2, Lambda and RDS do.
  - `compose.yaml` publishes ports 4566, 7001 to 7099 for databases and 8080 to 8089 for load balancers.
  - Run only one Floci on a Docker engine. After a second one was started and stopped, the first had lost
    its VPC networks and could not launch instances until it was restarted.
- **Decisions:**
  - Public home is the company GitHub organization, https://github.com/SynthelSoftware (decided
    2027-01-01). Finished, tested work is pushed to `main`. Releases and npm need separate approval.
  - Hosts named with `--allow-endpoint` must still resolve to a private or loopback address.
  - The bucket list selects one bucket at a time, like AWS.
  - Browser tests use installed Google Chrome. Playwright's own browser does not support macOS 13.
  - Objects sort only once all of them are loaded, because S3 itself returns them by name only.
  - Object ownership, ACLs, object lock and replication are outside the Phase 1 list and not offered.
  - Existing lifecycle rules are edited as JSON. The form creates prefix rules with common actions.
  - Deleting in IAM first removes what is in the way, as the AWS console does. The dialog lists every step.
  - Not in the Phase 2 list and not offered: console passwords, MFA, permissions boundaries, instance
    profiles, identity providers and renaming users.
  - Users and roles are created in steps, as in the AWS console.
  - Update gets the newest `main` with Git, and the Floci version in `compose.yaml`, which is the one the
    tests ran with, not always Floci's newest. In development mode it updates only Floci.
  - A guard stands in front of Floci's port, see ADR 0004. Floci's own console stays off.
  - The user's name is asked once for each browser and stays there.
  - "VPC and more" starts with the values of the example in the AWS documentation. AWS does not publish
    its naming pattern, so the names are AWSome's own. It does not offer IPv6 or VPC endpoints.
  - Pages are built from the public AWS documentation for every service, without screenshots.
  - Deleting a VPC first deletes what belongs to it, as the AWS console does. The dialog lists every
    step, and network interfaces, such as those of NAT gateways, block it.
  - Not in the Phase 3 list and not offered: IPv6 and secondary CIDR blocks
    for VPCs and subnets, peering, endpoints, DHCP options, flow logs and changing the main route table.
  - In Floci, rebooting a stopped EC2 instance keeps it from starting again. Offer Reboot only for
    running instances. Floci also accepts instance types that do not exist.
  - Node.js runs the server's TypeScript directly, so the server has no build step yet.

## Phase 0A: Foundation

Stop for review afterwards.

- [x] Project guide and roadmap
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
- [x] CODE_OF_CONDUCT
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

- [x] Users.
- [x] Groups.
- [x] Roles.
- [x] Policies.
- [x] Access keys.
- [x] Trust policies.
- [x] JSON editor.
- [x] Policy validation.
- [x] Tags.
- [x] Integration tests.
- [x] Playwright workflows.
- [x] Performance report.

Stop for review afterwards.

**First public release follows Phase 2 (needs separate approval).**

## Phase 3: VPC

- [x] VPCs.
- [x] Subnets.
- [x] Route tables.
- [x] Internet gateways.
- [x] NAT gateways.
- [x] Security groups.
- [x] Network ACLs.
- [x] Resource relationships.
- [x] Integration tests.
- [x] Playwright workflows.
- [x] Performance report.

Stop for review afterwards.

## Console parity: VPC, IAM and S3

Match the steps, field names, order and defaults of the AWS console. Keep AWSome's own name, logo,
colors and notice.

- [x] Edit all security group rules on one page.
- [x] Edit all routes on one page.
- [x] Edit all network ACL rules on one page.
- [x] Actions menus. VPC only; IAM and S3 use buttons.
- [x] Details below a list when a row is selected. VPC only, without Elastic IPs.
- [x] "VPC and more", with a preview.
- [x] Allocate an Elastic IP address while creating a NAT gateway.
- [x] Steps for creating IAM users and roles.
- [ ] Compare every S3, IAM and VPC page with the real console.

## Phase 4: EC2 and EBS

- [x] Launch wizard.
- [x] Instance list.
- [x] Instance details.
- [x] Instance states.
- [x] Key pairs.
- [x] AMIs.
- [x] Volumes.
- [x] Snapshots.
- [x] Elastic IPs.
- [x] User data.
- [x] Integration tests.
- [x] Playwright workflows.
- [x] Performance report.

Results on 2027-01-01, on a Mac with Colima: a launch request took about 20 ms and the Alpine instance
ran within seconds. The idle server needs 131 MB, and 196 MB after EC2 was opened. The first load is
431 kB of JavaScript, gzipped; EC2 pages load only when opened.

Not offered: connecting to an instance from the browser, more than one volume at launch (attach them
afterwards), instance profiles, spot instances, IPv6, and termination protection, which Floci ignores.
Only Alpine was launched. Other images are downloaded by Floci at their first launch.

## Chosen services

The services were chosen by the owner on 2027-01-01: IAM, VPC, EC2, Elastic Load Balancing, Auto
Scaling, S3, EBS, RDS, DynamoDB, Lambda, API Gateway, SQS, SNS, CloudWatch and CloudFormation.

## Phase 5: Elastic Load Balancing and Auto Scaling

- [x] Load balancers.
- [x] Listeners and rules.
- [x] Target groups and their health.
- [x] Launch templates.
- [x] Auto Scaling groups.
- [x] Scaling policies and activity.
- [x] Integration tests, Playwright workflows and performance report.

`compose.yaml` publishes ports 8080 to 8089 for listeners. A test opened a page that an Auto Scaling
instance served through a load balancer on this computer.

Not offered: Network and Gateway Load Balancers, HTTPS listeners (they need certificates), IP and
Lambda targets, rules by source IP address (wrong in Floci), step and scheduled scaling, mixed
instance types and notifications.

## Phase 6: Lambda and CloudWatch

- [x] Functions, with creation, code editor and deployment.
- [x] Test events.
- [x] Environment variables, triggers and execution configuration.
- [x] CloudWatch log groups, streams and events.
- [x] CloudWatch metrics and alarms.
- [x] Integration tests, Playwright workflows and performance report.

Running a function needs the runtime image of AWS, several hundred megabytes. The tests that run one
work only in GitHub's checks, or locally with `AWSOME_LAMBDA_IMAGES=1`.

Not offered: container images, layers, versions, aliases, function URLs, concurrency settings,
dashboards, Logs Insights and metric math.

## Phase 7: DynamoDB, SQS and SNS

- [x] DynamoDB tables, items, indexes and configuration.
- [x] SQS queues, configuration and messages.
- [x] SNS topics, subscriptions and publishing.
- [x] Integration tests, Playwright workflows and performance report.

Found while building: the SDK sends SQS requests to the host in the queue URL. That is turned off and
tested, because the URL comes from the browser.

Not offered: the PartiQL editor, global tables, backups on demand, exports, dead-letter queue redrive
and delivery policies of SNS.

## Phase 8: RDS, API Gateway and CloudFormation

- [x] RDS instances and configuration.
- [x] API Gateway APIs, resources, routes, integrations and stages.
- [x] CloudFormation stacks, templates and events.
- [x] Integration tests, Playwright workflows and performance report.

Found while building: Floci deletes a database without taking the final snapshot it was asked for. The
console takes a normal snapshot first, and the server refuses the unsafe option.

The database tests download images, so they run in GitHub's checks, or locally with `AWSOME_RDS_IMAGES=1`.

Not offered: Aurora, Multi-AZ and read replicas, parameter and subnet groups, other RDS engines,
WebSocket APIs, authorizers, API keys, custom domains, method tests, change sets, nested stacks from S3,
StackSets and drift detection.

## Later, on request

Outside the chosen services. Floci answers for these, and they are practical to add:

- Integration and configuration: EventBridge, EventBridge Scheduler, Step Functions, Secrets Manager,
  Parameter Store and KMS.
- Containers: ECR, ECS, EKS and Batch.
- Web: Route 53, Certificate Manager, CloudFront, Cognito and SES.
- Data: ElastiCache, Kinesis, Firehose, MSK, Amazon MQ, Glue, Athena, OpenSearch, Redshift and EFS.
- Delivery: CodeBuild, CodePipeline and CodeDeploy.

Floci also answers for these, but few people practise them locally, or the emulator gives fixed answers:
AppSync, Backup, Bedrock, CloudTrail, Config, DMS, DocumentDB, Elastic Beanstalk, EMR, GuardDuty, IoT,
Lake Formation, Lightsail, MemoryDB, Neptune, Organizations, SageMaker, Textract, Transcribe, Transfer
Family, WAF and about 50 more.

## Not practical

Floci 2.8.0 does not offer these, so there is nothing for AWSome to manage: CodeCommit, Glacier,
MediaConvert, Private CA, Serverless Application Repository, Shield and Support. Neither do products
without an emulator, such as WorkSpaces, FSx, GameLift, Direct Connect and Outposts.

How this was decided: on 2027-01-01, read-only operations of 146 AWS SDK clients were called on Floci
2.8.0, and 137 answered. That shows a service responds, not that changes work. Each operation is still
tested before the console offers it.
