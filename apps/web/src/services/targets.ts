import {
  dynamodbInputs,
  lambdaInputs,
  snsInputs,
  sqsInputs,
  type DynamodbOutputs,
  type LambdaOutputs,
  type SnsOutputs,
  type SqsOutputs,
} from '@awsome/shared';
import { useQuery } from '@tanstack/react-query';
import { serviceApi } from '../aws.tsx';
import { useRegion } from '../preferences.ts';

// Resources of one service that a form of another one offers. Importing the pages of those
// services instead would load all of them.
const lambda = serviceApi<LambdaOutputs>()({
  service: 'lambda',
  inputs: lambdaInputs,
  next: ['NextMarker', 'Marker'],
});
const sns = serviceApi<SnsOutputs>()({
  service: 'sns',
  inputs: snsInputs,
  next: ['NextToken', 'NextToken'],
});
const sqs = serviceApi<SqsOutputs>()({
  service: 'sqs',
  inputs: sqsInputs,
  next: ['NextToken', 'NextToken'],
});
const dynamodb = serviceApi<DynamodbOutputs>()({
  service: 'dynamodb',
  inputs: dynamodbInputs,
  next: ['LastEvaluatedTableName', 'ExclusiveStartTableName'],
});
const lastPart = (arn: string) => arn.split(':').at(-1)!;

export function useFunctions(enabled = true) {
  const query = lambda.useAll('ListFunctions', {}, (page) => page.Functions, { enabled });
  const options = (query.data ?? []).map(({ FunctionArn, FunctionName }) => ({
    value: FunctionArn,
    label: FunctionName,
  }));
  return { ...query, options };
}
export function useTopicOptions() {
  const query = sns.useAll('ListTopics', {}, (page) => page.Topics);
  const options = (query.data ?? []).map(({ TopicArn }) => ({
    value: TopicArn,
    label: lastPart(TopicArn),
  }));
  return { ...query, options };
}
export function useQueueOptions(enabled = true) {
  const [region] = useRegion();
  const query = useQuery({
    queryKey: [...sqs.key, region, 'arns'],
    queryFn: async ({ signal }) => {
      const input = { MaxResults: 1000 };
      const urls = await sqs.all('ListQueues', region!, input, (page) => page.QueueUrls, signal);
      // "http://localhost:4566/000000000000/orders"
      return urls.map((url) => {
        const [account, name] = url.split('/').slice(-2);
        return { value: `arn:aws:sqs:${region}:${account}:${name}`, label: name! };
      });
    },
    enabled: enabled && region !== undefined,
  });
  return { ...query, options: query.data ?? [] };
}
/** The tables whose changes can be read. */
export function useStreams() {
  const [region] = useRegion();
  const query = useQuery({
    queryKey: [...dynamodb.key, region, 'streams'],
    queryFn: async ({ signal }) => {
      const names = await dynamodb.all(
        'ListTables',
        region!,
        {},
        (page) => page.TableNames,
        signal,
      );
      const read = (TableName: string) =>
        dynamodb.call('DescribeTable', region!, { TableName }, signal);
      return (await Promise.all(names.map(read))).flatMap(({ Table: table }) =>
        table.StreamSpecification?.StreamEnabled && table.LatestStreamArn
          ? [{ value: table.LatestStreamArn, label: table.TableName }]
          : [],
      );
    },
    enabled: region !== undefined,
  });
  return { ...query, options: query.data ?? [] };
}
