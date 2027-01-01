import { generateKeyPairSync } from 'node:crypto';
import {
  regionHeader,
  type ApiErrorBody,
  type Ec2Input,
  type Ec2Operation,
  type Ec2Outputs,
  type InstanceState,
} from '@awsome/shared';
import { afterAll, expect, test } from 'vitest';
import { createApp } from '../../../../apps/server/src/app.ts';
import { loadConfig } from '../../../../apps/server/src/config.ts';

const app = createApp(loadConfig([], process.env)!);
const made: (() => Promise<unknown>)[] = [];
afterAll(async () => {
  for (const remove of made.reverse()) await remove();
});

async function call(operation: Ec2Operation, input: object) {
  const response = await app.request(`/api/ec2/${operation}`, {
    method: 'POST',
    body: JSON.stringify(input),
    headers: {
      host: 'localhost:3000',
      origin: 'http://localhost:3000',
      [regionHeader]: 'eu-west-1',
    },
  });
  return { status: response.status, body: (await response.json()) as unknown };
}
async function ok<Name extends Ec2Operation>(name: Name, input: Ec2Input<Name>) {
  const { status, body } = await call(name, input);
  expect([name, status, body]).toEqual([name, 200, expect.anything()]);
  return body as Name extends keyof Ec2Outputs ? Ec2Outputs[Name] : object;
}
const message = async (name: Ec2Operation, input: object) =>
  ((await call(name, input)).body as ApiErrorBody).error.message;
const by = (Name: string, value: string) => ({ Filters: [{ Name, Values: [value] }] });

async function read(InstanceId: string) {
  const { Reservations } = await ok('DescribeInstances', by('instance-id', InstanceId));
  return Reservations![0]!.Instances![0]!;
}
const until = (InstanceId: string, state: InstanceState) =>
  expect.poll(async () => (await read(InstanceId)).State.Name, { timeout: 50_000 }).toBe(state);
async function volume(VolumeId: string) {
  return (await ok('DescribeVolumes', by('volume-id', VolumeId))).Volumes![0]!;
}

test('key pairs are created, imported and deleted', async () => {
  const KeyName = `awsome-test-${Date.now()}`;
  const input = { KeyName, KeyType: 'ed25519', KeyFormat: 'pem' } as const;
  const { KeyPairId, KeyMaterial } = await ok('CreateKeyPair', input);
  made.push(() => call('DeleteKeyPair', { KeyPairId }));
  expect(KeyMaterial).toMatch(/^-----BEGIN .*PRIVATE KEY/);
  expect(await message('CreateKeyPair', input)).toMatch(/already exists/);
  const { KeyPairs } = await ok('DescribeKeyPairs', by('key-name', KeyName));
  expect(KeyPairs).toMatchObject([{ KeyPairId, KeyName, KeyType: 'ed25519' }]);

  const raw = generateKeyPairSync('ed25519').publicKey.export({ format: 'jwk' }).x!;
  const key = Buffer.concat([
    Buffer.from('\0\0\0\x0bssh-ed25519\0\0\0\x20'),
    Buffer.from(raw, 'base64url'),
  ]);
  const publicKey = `ssh-ed25519 ${key.toString('base64')} test`;
  const imported = await ok('ImportKeyPair', {
    KeyName: `${KeyName}-own`,
    PublicKeyMaterial: publicKey,
  });
  await ok('DeleteKeyPair', { KeyPairId: imported.KeyPairId });
  await ok('DeleteKeyPair', { KeyPairId });
  expect((await ok('DescribeKeyPairs', by('key-name', KeyName))).KeyPairs).toEqual([]);
});

test('volumes and snapshots', { timeout: 60_000 }, async () => {
  const gp3 = { VolumeType: 'gp3', AvailabilityZone: 'eu-west-1a' } as const;
  expect(await message('CreateVolume', gp3)).toBe('Enter the size in GiB.');
  expect(await message('CreateVolume', { ...gp3, Size: 1, Iops: 100 })).toMatch(/3000 and 80000/);
  const { VolumeId } = await ok('CreateVolume', {
    ...gp3,
    Size: 1,
    TagSpecifications: [{ ResourceType: 'volume', Tags: [{ Key: 'Name', Value: 'awsome-test' }] }],
  });
  made.push(() => call('DeleteVolume', { VolumeId }));
  await ok('ModifyVolume', { VolumeId, VolumeType: 'gp3', Size: 10, Iops: 4000 });
  await expect.poll(() => volume(VolumeId)).toMatchObject({ Size: 10, Iops: 4000 });

  const { SnapshotId } = await ok('CreateSnapshot', { VolumeId, Description: 'For a test' });
  made.push(() => call('DeleteSnapshot', { SnapshotId }));
  const find = () =>
    ok('DescribeSnapshots', { OwnerIds: ['self'], ...by('snapshot-id', SnapshotId) });
  await expect
    .poll(async () => (await find()).Snapshots![0]!.State, { timeout: 50_000 })
    .toBe('completed');
  const copy = await ok('CreateVolume', { ...gp3, SnapshotId });
  expect((await volume(copy.VolumeId)).SnapshotId).toBe(SnapshotId);
  await ok('DeleteVolume', { VolumeId: copy.VolumeId });
  await ok('DeleteSnapshot', { SnapshotId });
  expect((await find()).Snapshots).toEqual([]);
});

test('an instance from launch to termination', { timeout: 170_000 }, async () => {
  const types = (await ok('DescribeInstanceTypes', {})).InstanceTypes!;
  expect(types.find(({ InstanceType }) => InstanceType === 't3.micro')).toMatchObject({
    VCpuInfo: { DefaultVCpus: 2 },
    ProcessorInfo: { SupportedArchitectures: expect.arrayContaining(['x86_64']) },
  });
  const { Images } = await ok('DescribeImages', by('image-id', 'ami-alpine'));
  expect(Images).toHaveLength(1);
  const { Subnets } = await ok('DescribeSubnets', by('default-for-az', 'true'));
  const { SubnetId, VpcId, AvailabilityZone } = Subnets![0]!;
  const { SecurityGroups } = await ok('DescribeSecurityGroups', by('vpc-id', VpcId));
  const group = SecurityGroups!.find(({ GroupName }) => GroupName === 'default')!.GroupId;
  const UserData = Buffer.from('#!/bin/sh\necho hello > /tmp/hello').toString('base64');

  const { Instances } = await ok('RunInstances', {
    ImageId: 'ami-alpine',
    InstanceType: 't3.micro',
    MinCount: 1,
    MaxCount: 1,
    UserData,
    NetworkInterfaces: [
      { DeviceIndex: 0, SubnetId, AssociatePublicIpAddress: true, Groups: [group] },
    ],
    BlockDeviceMappings: [
      {
        DeviceName: '/dev/xvda',
        Ebs: { VolumeSize: 9, VolumeType: 'gp3', DeleteOnTermination: true },
      },
    ],
    TagSpecifications: [
      { ResourceType: 'instance', Tags: [{ Key: 'Name', Value: 'awsome-test' }] },
    ],
  });
  const { InstanceId } = Instances[0]!;
  const InstanceIds = [InstanceId];
  made.push(() => call('TerminateInstances', { InstanceIds }));
  await until(InstanceId, 'running');
  expect(await read(InstanceId)).toMatchObject({
    SubnetId,
    SecurityGroups: [{ GroupId: group }],
    Tags: [{ Key: 'Name', Value: 'awsome-test' }],
    PublicIpAddress: expect.any(String),
  });
  const attribute = { InstanceId, Attribute: 'userData' } as const;
  expect((await ok('DescribeInstanceAttribute', attribute)).UserData?.Value).toBe(UserData);
  const { InstanceStatuses } = await ok('DescribeInstanceStatus', { InstanceIds });
  expect(InstanceStatuses).toMatchObject([{ InstanceStatus: { Status: 'ok' } }]);
  const disks = await ok('DescribeVolumes', by('attachment.instance-id', InstanceId));
  expect(disks.Volumes).toMatchObject([{ Size: 9, VolumeType: 'gp3' }]);

  const { VolumeId } = await ok('CreateVolume', {
    Size: 1,
    VolumeType: 'gp3',
    AvailabilityZone: AvailabilityZone,
  });
  made.push(() => call('DeleteVolume', { VolumeId }));
  await ok('AttachVolume', { VolumeId, InstanceId, Device: '/dev/sdf' });
  await expect.poll(async () => (await volume(VolumeId)).State).toBe('in-use');
  await ok('DetachVolume', { VolumeId });
  await expect.poll(async () => (await volume(VolumeId)).State).toBe('available');

  const { AllocationId } = await ok('AllocateAddress', { Domain: 'vpc' });
  made.push(() => call('ReleaseAddress', { AllocationId }));
  const { AssociationId } = await ok('AssociateAddress', { AllocationId, InstanceId });
  const address = async () =>
    (await ok('DescribeAddresses', by('allocation-id', AllocationId))).Addresses![0]!;
  expect((await address()).InstanceId).toBe(InstanceId);
  await ok('DisassociateAddress', { AssociationId });
  expect((await address()).AssociationId).toBeUndefined();

  const { ImageId } = await ok('CreateImage', {
    InstanceId,
    Name: `awsome-test-${Date.now()}`,
    NoReboot: true,
  });
  made.push(() => call('DeregisterImage', { ImageId }));
  const own = async () => (await ok('DescribeImages', { Owners: ['self'] })).Images ?? [];
  expect((await own()).map((image) => image.ImageId)).toContain(ImageId);
  await ok('DeregisterImage', { ImageId });
  expect((await own()).map((image) => image.ImageId)).not.toContain(ImageId);

  await ok('RebootInstances', { InstanceIds });
  await until(InstanceId, 'running');
  await ok('StopInstances', { InstanceIds });
  await until(InstanceId, 'stopped');
  await ok('ModifyInstanceAttribute', { InstanceId, InstanceType: { Value: 't3.small' } });
  await ok('ModifyInstanceAttribute', { InstanceId, Groups: [group] });
  expect((await read(InstanceId)).InstanceType).toBe('t3.small');
  await ok('StartInstances', { InstanceIds });
  await until(InstanceId, 'running');
  await ok('TerminateInstances', { InstanceIds });
  await until(InstanceId, 'terminated');
  const left = await ok('DescribeVolumes', by('attachment.instance-id', InstanceId));
  expect(left.Volumes).toEqual([]);
});
