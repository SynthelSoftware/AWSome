import { ec2Inputs } from '@awsome/shared';
import { directOperations } from '../../direct.ts';

export const ec2Operations = directOperations({
  inputs: ec2Inputs,
  reads: /^Describe/,
  pageField: 'NextToken',
  load: () => import('@aws-sdk/client-ec2'),
  client: ({ clients, region }) => clients.ec2(region),
});
