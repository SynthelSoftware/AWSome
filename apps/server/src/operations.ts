import type { OperationCapability } from '@awsome/shared';
import type { Operation } from './operation.ts';
import { autoscalingOperations } from './services/autoscaling/operations.ts';
import { cloudwatchOperations } from './services/cloudwatch/operations.ts';
import { ec2Operations } from './services/ec2/operations.ts';
import { elbv2Operations } from './services/elbv2/operations.ts';
import { iamOperations } from './services/iam/operations.ts';
import { apigatewayOperations, apigatewayv2Operations } from './services/apigateway/operations.ts';
import { cloudformationOperations } from './services/cloudformation/operations.ts';
import { rdsOperations } from './services/rds/operations.ts';
import { dynamodbOperations } from './services/dynamodb/operations.ts';
import { snsOperations } from './services/sns/operations.ts';
import { sqsOperations } from './services/sqs/operations.ts';
import { lambdaOperations } from './services/lambda/operations.ts';
import { logsOperations } from './services/logs/operations.ts';
import { s3Operations } from './services/s3/operations.ts';

/** Every AWS call the browser can trigger. Register a new service here. */
const services = new Map(
  Object.entries({
    s3: s3Operations,
    iam: iamOperations,
    ec2: ec2Operations,
    elbv2: elbv2Operations,
    autoscaling: autoscalingOperations,
    cloudwatch: cloudwatchOperations,
    logs: logsOperations,
    lambda: lambdaOperations,
    dynamodb: dynamodbOperations,
    apigateway: apigatewayOperations,
    apigatewayv2: apigatewayv2Operations,
    cloudformation: cloudformationOperations,
    rds: rdsOperations,
    sns: snsOperations,
    sqs: sqsOperations,
  }).map(([service, operations]) => [service, new Map(Object.entries(operations))] as const),
);

export function findOperation(service: string, name: string): Operation | undefined {
  return services.get(service)?.get(name);
}

export function describeOperations(): Record<string, Record<string, OperationCapability>> {
  return Object.fromEntries(
    [...services].map(([service, operations]) => [
      service,
      Object.fromEntries(
        [...operations].map(([name, { kind, status, paginated, note }]) => [
          name,
          { kind, status, paginated, ...(note && { note }) },
        ]),
      ),
    ]),
  );
}
