import { logsInputs } from '@awsome/shared';
import { directOperations } from '../../direct.ts';

export const logsOperations = directOperations({
  inputs: logsInputs,
  reads: /^(List|Describe|Filter)/,
  pageField: 'nextToken',
  load: () => import('@aws-sdk/client-cloudwatch-logs'),
  client: ({ clients, region }) => clients.logs(region),
});
