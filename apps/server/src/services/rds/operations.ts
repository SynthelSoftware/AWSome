import { rdsInputs } from '@awsome/shared';
import { directOperations } from '../../direct.ts';

export const rdsOperations = directOperations({
  inputs: rdsInputs,
  reads: /^(List|Describe)/,
  pageField: 'Marker',
  load: () => import('@aws-sdk/client-rds'),
  client: ({ clients, region }) => clients.rds(region),
  // Creating one starts a container.
  timeouts: { CreateDBInstance: 60_000, RestoreDBInstanceFromDBSnapshot: 60_000 },
});
