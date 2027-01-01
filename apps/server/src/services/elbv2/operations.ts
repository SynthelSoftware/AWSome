import { elbInputs } from '@awsome/shared';
import { directOperations } from '../../direct.ts';

export const elbv2Operations = directOperations({
  inputs: elbInputs,
  reads: /^Describe/,
  pageField: 'Marker',
  load: () => import('@aws-sdk/client-elastic-load-balancing-v2'),
  client: ({ clients, region }) => clients.elbv2(region),
});
