import { autoscalingInputs } from '@awsome/shared';
import { directOperations } from '../../direct.ts';

export const autoscalingOperations = directOperations({
  inputs: autoscalingInputs,
  reads: /^Describe/,
  pageField: 'NextToken',
  load: () => import('@aws-sdk/client-auto-scaling'),
  client: ({ clients, region }) => clients.autoscaling(region),
});
