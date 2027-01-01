import os from 'node:os';
import { IAMClient } from '@aws-sdk/client-iam';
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
  const s3 = new Map<string, S3Client>();
  return {
    /** IAM is one global service, which AWS runs in us-east-1. */
    iam: new IAMClient({ ...options, region: 'us-east-1' }),
    s3(region: string): S3Client {
      let client = s3.get(region);
      if (!client) {
        client = new S3Client({ ...options, region, forcePathStyle: true });
        s3.set(region, client);
      }
      return client;
    },
  };
}
