import { snsInputs } from '@awsome/shared';
import { directOperations } from '../../direct.ts';

export const snsOperations = directOperations({
  inputs: snsInputs,
  reads: /^(List|Get)/,
  pageField: 'NextToken',
  load: () => import('@aws-sdk/client-sns'),
  client: ({ clients, region }) => clients.sns(region),
});
