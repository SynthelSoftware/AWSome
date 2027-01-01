import { cloudformationInputs } from '@awsome/shared';
import { directOperations } from '../../direct.ts';

export const cloudformationOperations = directOperations({
  inputs: cloudformationInputs,
  reads: /^(List|Describe|Get)/,
  pageField: 'NextToken',
  load: () => import('@aws-sdk/client-cloudformation'),
  client: ({ clients, region }) => clients.cloudformation(region),
});
