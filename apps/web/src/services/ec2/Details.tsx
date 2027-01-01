import { fromBase64 } from '@awsome/shared';
import Box from '@cloudscape-design/components/box';
import Container from '@cloudscape-design/components/container';
import Header from '@cloudscape-design/components/header';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import SpaceBetween from '@cloudscape-design/components/space-between';
import type { ReactNode } from 'react';
import { formatDate } from '../../format.ts';
import { Load } from '../../Load.tsx';
import { ResourceTable } from '../../ResourceTable.tsx';
import { InstanceState } from '../vpc/actions.tsx';
import { ResourceDetail, type PanelProps } from '../vpc/Details.tsx';
import { label, useEc2, useResources, type Resource } from '../vpc/ec2.ts';
import { State } from '../vpc/Lists.tsx';
import { LinkButton, ResourceLink } from '../vpc/parts.tsx';

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <Container header={<Header variant="h2">{title}</Header>}>{children}</Container>
);

export const InstanceDetail = ({ id }: PanelProps) => (
  <ResourceDetail
    id={id}
    kind="instance"
    actions={(instance) => <InstanceState items={[instance]} />}
    summary={(instance) => [
      { label: 'Instance state', value: <State>{instance.State.Name}</State> },
      { label: 'Instance type', value: instance.InstanceType },
      { label: 'Public IPv4 address', value: instance.PublicIpAddress || '-' },
      { label: 'Private IPv4 address', value: instance.PrivateIpAddress || '-' },
      { label: 'AMI ID', value: <ResourceLink kind="image" id={instance.ImageId} /> },
      { label: 'Key pair', value: instance.KeyName || '-' },
      { label: 'Platform', value: instance.PlatformDetails ?? '-' },
      { label: 'Launch time', value: formatDate(instance.LaunchTime) },
    ]}
    tabs={(instance) => [
      {
        id: 'status',
        label: 'Status and user data',
        content: (
          <SpaceBetween size="l">
            {instance.State.Name === 'running' && <StatusChecks id={instance.Id} />}
            {instance.State.Name !== 'terminated' && <UserData id={instance.Id} />}
          </SpaceBetween>
        ),
      },
      {
        id: 'security',
        label: 'Security',
        content: (
          <Section title="Security groups">
            {instance.SecurityGroups?.map(({ GroupId, GroupName }) => (
              <div key={GroupId}>
                <ResourceLink kind="securityGroup" id={GroupId} /> {GroupName}
              </div>
            ))}
          </Section>
        ),
      },
      {
        id: 'networking',
        label: 'Networking',
        content: (
          <Section title="Networking">
            <KeyValuePairs
              columns={3}
              items={[
                {
                  label: 'VPC',
                  value: instance.VpcId ? <ResourceLink kind="vpc" id={instance.VpcId} /> : '-',
                },
                {
                  label: 'Subnet',
                  value: instance.SubnetId ? (
                    <ResourceLink kind="subnet" id={instance.SubnetId} />
                  ) : (
                    '-'
                  ),
                },
                { label: 'Availability Zone', value: instance.Placement?.AvailabilityZone ?? '-' },
                { label: 'Private DNS name', value: instance.PrivateDnsName || '-' },
                { label: 'Public DNS name', value: instance.PublicDnsName || '-' },
              ]}
            />
          </Section>
        ),
      },
      { id: 'storage', label: 'Storage', content: <Disks instance={instance} /> },
    ]}
  />
);

function StatusChecks({ id }: { id: string }) {
  return (
    <Section title="Status checks">
      <Load query={useEc2('DescribeInstanceStatus', { InstanceIds: [id] })} what="status checks">
        {({ InstanceStatuses }) => {
          const status = InstanceStatuses?.[0];
          return (
            <KeyValuePairs
              columns={2}
              items={[
                {
                  label: 'System status',
                  value: status?.SystemStatus ? <State>{status.SystemStatus.Status}</State> : '-',
                },
                {
                  label: 'Instance status',
                  value: status?.InstanceStatus ? (
                    <State>{status.InstanceStatus.Status}</State>
                  ) : (
                    '-'
                  ),
                },
              ]}
            />
          );
        }}
      </Load>
    </Section>
  );
}

function UserData({ id }: { id: string }) {
  const query = useEc2('DescribeInstanceAttribute', { InstanceId: id, Attribute: 'userData' });
  return (
    <Section title="User data">
      <Load query={query} what="user data">
        {({ UserData: data }) =>
          data?.Value ? (
            <Box variant="code">
              <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {fromBase64(data.Value)}
              </span>
            </Box>
          ) : (
            'No user data.'
          )
        }
      </Load>
    </Section>
  );
}

function Disks({ instance }: { instance: Resource<'instance'> }) {
  return (
    <ResourceTable
      id="ec2.disks"
      title="Volumes"
      singular="volume"
      plural="volumes"
      query={useResources('volume', ['attachment.instance-id', instance.Id])}
      keyOf={({ Id }) => Id}
      nameOf={label}
      columns={[
        { id: 'id', header: 'Volume ID', cell: ({ Id }) => <ResourceLink kind="volume" id={Id} /> },
        {
          id: 'device',
          header: 'Device name',
          cell: ({ Attachments }) => Attachments?.[0]?.Device ?? '-',
        },
        { id: 'size', header: 'Size', cell: ({ Size }) => `${Size} GiB` },
        {
          id: 'delete',
          header: 'Delete on termination',
          cell: ({ Attachments }) => (Attachments?.[0]?.DeleteOnTermination ? 'Yes' : 'No'),
        },
      ]}
      actions={() => <LinkButton href="/ec2/create-volume">Create volume</LinkButton>}
    />
  );
}

export const ImageDetail = ({ id }: PanelProps) => (
  <ResourceDetail
    id={id}
    kind="image"
    summary={(image) => [
      { label: 'Status', value: <State>{image.State}</State> },
      { label: 'AMI ID', value: image.Id },
      { label: 'Description', value: image.Description || '-' },
      { label: 'Architecture', value: image.Architecture ?? '-' },
      { label: 'Owner', value: image.ImageOwnerAlias ?? image.OwnerId ?? '-' },
      { label: 'Root device', value: image.RootDeviceName ?? '-' },
      { label: 'Virtualization type', value: image.VirtualizationType ?? '-' },
      { label: 'Creation date', value: formatDate(image.CreationDate) },
    ]}
    tabs={() => []}
  />
);

export const VolumeDetail = ({ id }: PanelProps) => (
  <ResourceDetail
    id={id}
    kind="volume"
    summary={(volume) => {
      const attached = volume.Attachments?.[0];
      return [
        { label: 'Volume state', value: <State>{volume.State}</State> },
        { label: 'Type', value: volume.VolumeType },
        { label: 'Size', value: `${volume.Size} GiB` },
        { label: 'IOPS', value: volume.Iops ?? '-' },
        { label: 'Throughput', value: volume.Throughput ? `${volume.Throughput} MiB/s` : '-' },
        { label: 'Availability Zone', value: volume.AvailabilityZone },
        { label: 'Encryption', value: volume.Encrypted ? 'Encrypted' : 'Not encrypted' },
        {
          label: 'Snapshot',
          value: volume.SnapshotId ? <ResourceLink kind="snapshot" id={volume.SnapshotId} /> : '-',
        },
        {
          label: 'Attached to',
          value: attached ? (
            <>
              <ResourceLink kind="instance" id={attached.InstanceId} /> as {attached.Device}
            </>
          ) : (
            '-'
          ),
        },
        { label: 'Created', value: formatDate(volume.CreateTime) },
      ];
    }}
    tabs={() => []}
  />
);

export const SnapshotDetail = ({ id }: PanelProps) => (
  <ResourceDetail
    id={id}
    kind="snapshot"
    summary={(snapshot) => [
      { label: 'Snapshot status', value: <State>{snapshot.State}</State> },
      { label: 'Progress', value: snapshot.Progress ?? '-' },
      { label: 'Volume', value: <ResourceLink kind="volume" id={snapshot.VolumeId} /> },
      { label: 'Volume size', value: `${snapshot.VolumeSize} GiB` },
      { label: 'Description', value: snapshot.Description || '-' },
      { label: 'Started', value: formatDate(snapshot.StartTime) },
    ]}
    tabs={() => []}
  />
);

export const KeyPairDetail = ({ id }: PanelProps) => (
  <ResourceDetail
    id={id}
    kind="keyPair"
    summary={(pair) => [
      { label: 'Name', value: pair.KeyName },
      { label: 'Type', value: pair.KeyType ?? '-' },
      { label: 'Fingerprint', value: pair.KeyFingerprint ?? '-' },
      { label: 'Created', value: formatDate(pair.CreateTime) },
    ]}
    tabs={() => []}
  />
);
