import { cloudwatchInputs } from '@awsome/shared';
import { directOperations } from '../../direct.ts';

export const cloudwatchOperations = directOperations({
  inputs: cloudwatchInputs,
  reads: /^(List|Get|Describe)/,
  pageField: 'NextToken',
  load: () => import('@aws-sdk/client-cloudwatch'),
  client: ({ clients, region }) => clients.cloudwatch(region),
});
