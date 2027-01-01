# Changelog

## Unreleased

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
- Services menu, favorites and recently visited services.
- Security: websites can no longer reach the emulator, links to function code cannot lead to another
  server, and hidden CloudFormation values stay out of CLI commands. Run `docker compose up -d` once.
- Capability report, `npm run doctor` and single-process production mode.
