import os from 'node:os';
import { S3Client } from '@aws-sdk/client-s3';
import type { Config } from './config.ts';

// The SDK reads ~/.aws for general settings even when credentials are given. Point it at nothing.
process.env.AWS_CONFIG_FILE = os.devNull;
process.env.AWS_SHARED_CREDENTIALS_FILE = os.devNull;

export type AwsClients = ReturnType<typeof createClients>;

/** One client per service and region, all limited to the trusted endpoint. */
export function createClients({ endpoint, credentials }: Pick<Config, 'endpoint' | 'credentials'>) {
  const options = {
    endpoint: endpoint.url.origin,
    credentials,
    // No automatic retries: a repeated write could act twice.
    maxAttempts: 1,
    requestHandler: {
      httpAgent: endpoint.agent,
      httpsAgent: endpoint.agent,
      connectionTimeout: 3000,
    },
  };
  const iam = perRegion(async (region) => {
    const { IAMClient } = await import('@aws-sdk/client-iam');
    return new IAMClient({ ...options, region });
  });
  return {
    endpoint,
    /** IAM is one global service, which AWS runs in us-east-1. */
    iam: () => iam('us-east-1'),
    s3: perRegion((region) => new S3Client({ ...options, region, forcePathStyle: true })),
    ec2: perRegion(async (region) => {
      const { EC2Client } = await import('@aws-sdk/client-ec2');
      return new EC2Client({ ...options, region });
    }),
    elbv2: perRegion(async (region) => {
      const { ElasticLoadBalancingV2Client } =
        await import('@aws-sdk/client-elastic-load-balancing-v2');
      return new ElasticLoadBalancingV2Client({ ...options, region });
    }),
    cloudwatch: perRegion(async (region) => {
      const { CloudWatchClient } = await import('@aws-sdk/client-cloudwatch');
      return new CloudWatchClient({ ...options, region });
    }),
    logs: perRegion(async (region) => {
      const { CloudWatchLogsClient } = await import('@aws-sdk/client-cloudwatch-logs');
      return new CloudWatchLogsClient({ ...options, region });
    }),
    lambda: perRegion(async (region) => {
      const { LambdaClient } = await import('@aws-sdk/client-lambda');
      return new LambdaClient({ ...options, region });
    }),
    apigateway: perRegion(async (region) => {
      const { APIGatewayClient } = await import('@aws-sdk/client-api-gateway');
      return new APIGatewayClient({ ...options, region });
    }),
    apigatewayv2: perRegion(async (region) => {
      const { ApiGatewayV2Client } = await import('@aws-sdk/client-apigatewayv2');
      return new ApiGatewayV2Client({ ...options, region });
    }),
    cloudformation: perRegion(async (region) => {
      const { CloudFormationClient } = await import('@aws-sdk/client-cloudformation');
      return new CloudFormationClient({ ...options, region });
    }),
    rds: perRegion(async (region) => {
      const { RDSClient } = await import('@aws-sdk/client-rds');
      return new RDSClient({ ...options, region });
    }),
    dynamodb: perRegion(async (region) => {
      const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb');
      return new DynamoDBClient({ ...options, region });
    }),
    sns: perRegion(async (region) => {
      const { SNSClient } = await import('@aws-sdk/client-sns');
      return new SNSClient({ ...options, region });
    }),
    sqs: perRegion(async (region) => {
      const { SQSClient } = await import('@aws-sdk/client-sqs');
      // The SDK would otherwise send requests to the host in the queue URL, whatever it is.
      return new SQSClient({ ...options, region, useQueueUrlAsEndpoint: false });
    }),
    autoscaling: perRegion(async (region) => {
      const { AutoScalingClient } = await import('@aws-sdk/client-auto-scaling');
      return new AutoScalingClient({ ...options, region });
    }),
  };
}

/** Creates a client the first time a region needs it, then keeps it. */
function perRegion<Client>(create: (region: string) => Client) {
  const clients = new Map<string, Client>();
  return (region: string): Client => {
    const client = clients.get(region) ?? create(region);
    clients.set(region, client);
    return client;
  };
}
