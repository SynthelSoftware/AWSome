import { iamInputs } from '@awsome/shared';
import { directOperations } from '../../direct.ts';

export const iamOperations = directOperations({
  inputs: iamInputs,
  reads: /^(Get|List)/,
  pageField: 'Marker',
  load: () => import('@aws-sdk/client-iam'),
  client: ({ clients }) => clients.iam(),
});
