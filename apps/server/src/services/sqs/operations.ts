import { sqsInputs } from '@awsome/shared';
import { directOperations } from '../../direct.ts';

export const sqsOperations = directOperations({
  inputs: sqsInputs,
  reads: /^(List|Get)/,
  pageField: 'NextToken',
  load: () => import('@aws-sdk/client-sqs'),
  client: ({ clients, region }) => clients.sqs(region),
});
