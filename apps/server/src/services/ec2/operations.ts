import { ec2Inputs } from '@awsome/shared';
import { directOperations } from '../../direct.ts';

type Module = typeof import('@aws-sdk/client-ec2');
/** The SDK takes only the instance types it knows. The emulator has its own list. */
type Loose = `${'RunInstances' | 'CreateLaunchTemplate' | 'CreateLaunchTemplateVersion'}Command`;
type Sdk = Omit<Module, Loose> & Record<Loose, new (input: object) => object>;

export const ec2Operations = directOperations({
  inputs: ec2Inputs,
  reads: /^Describe/,
  pageField: 'NextToken',
  load: () => import('@aws-sdk/client-ec2') as Promise<object> as Promise<Sdk>,
  client: ({ clients, region }) => clients.ec2(region),
});
