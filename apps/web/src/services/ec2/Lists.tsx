import Select from '@cloudscape-design/components/select';
import { useState } from 'react';
import { formatDate } from '../../format.ts';
import { InstanceState } from '../vpc/actions.tsx';
import { ResourceList, State } from '../vpc/Lists.tsx';
import { LinkButton, ResourceLink } from '../vpc/parts.tsx';
import {
  ImageDetail,
  InstanceDetail,
  KeyPairDetail,
  SnapshotDetail,
  VolumeDetail,
} from './Details.tsx';
import { CreateKeyPair } from './KeyPair.tsx';

export const InstanceList = () => (
  <ResourceList
    kind="instance"
    description="Virtual servers in this Region."
    panel={(id) => <InstanceDetail id={id} />}
    actions={(selected) => <InstanceState items={selected} />}
    create={
      <LinkButton primary href="/ec2/launch-instance">
        Launch instances
      </LinkButton>
    }
    columns={[
      {
        id: 'state',
        header: 'Instance state',
        cell: ({ State: state }) => <State>{state.Name}</State>,
      },
      {
        id: 'type',
        header: 'Instance type',
        cell: ({ InstanceType }) => InstanceType,
        sortingField: 'InstanceType',
      },
      {
        id: 'zone',
        header: 'Availability Zone',
        cell: ({ Placement }) => Placement?.AvailabilityZone ?? '-',
      },
      {
        id: 'public',
        header: 'Public IPv4 address',
        cell: ({ PublicIpAddress }) => PublicIpAddress || '-',
      },
      {
        id: 'key',
        header: 'Key name',
        cell: ({ KeyName }) => KeyName || '-',
        sortingField: 'KeyName',
      },
      {
        id: 'launched',
        header: 'Launch time',
        cell: ({ LaunchTime }) => formatDate(LaunchTime),
        sortingField: 'LaunchTime',
      },
    ]}
  />
);

const owners = [
  { value: 'self', label: 'Owned by me' },
  { value: 'public', label: 'Public images' },
];
export function ImageList() {
  const [owner, setOwner] = useState(owners[0]!);
  return (
    <ResourceList
      kind="image"
      description="Templates that instances start from."
      panel={(id) => <ImageDetail id={id} />}
      accept={({ ImageOwnerAlias, Public }) =>
        (owner.value === 'self') === (!ImageOwnerAlias && !Public)
      }
      filters={
        <Select
          ariaLabel="Filter by owner"
          options={owners}
          selectedOption={owner}
          onChange={({ detail }) =>
            setOwner(owners.find(({ value }) => value === detail.selectedOption.value)!)
          }
        />
      }
      create={
        <LinkButton primary href="/ec2/launch-instance">
          Launch instances
        </LinkButton>
      }
      columns={[
        { id: 'state', header: 'Status', cell: ({ State: state }) => <State>{state}</State> },
        {
          id: 'arch',
          header: 'Architecture',
          cell: ({ Architecture }) => Architecture ?? '-',
          sortingField: 'Architecture',
        },
        {
          id: 'created',
          header: 'Creation date',
          cell: ({ CreationDate }) => formatDate(CreationDate),
          sortingField: 'CreationDate',
        },
      ]}
    />
  );
}

export const VolumeList = () => (
  <ResourceList
    kind="volume"
    description="Disks for instances, kept apart from the instances themselves."
    panel={(id) => <VolumeDetail id={id} />}
    columns={[
      {
        id: 'type',
        header: 'Type',
        cell: ({ VolumeType }) => VolumeType,
        sortingField: 'VolumeType',
      },
      { id: 'size', header: 'Size', cell: ({ Size }) => `${Size} GiB`, sortingField: 'Size' },
      { id: 'iops', header: 'IOPS', cell: ({ Iops }) => Iops ?? '-', sortingField: 'Iops' },
      { id: 'zone', header: 'Availability Zone', cell: ({ AvailabilityZone }) => AvailabilityZone },
      { id: 'state', header: 'Volume state', cell: ({ State: state }) => <State>{state}</State> },
      {
        id: 'instance',
        header: 'Attached to',
        cell: ({ Attachments }) =>
          Attachments?.[0] ? <ResourceLink kind="instance" id={Attachments[0].InstanceId} /> : '-',
      },
    ]}
  />
);

export const SnapshotList = () => (
  <ResourceList
    kind="snapshot"
    description="Copies of volumes at one moment."
    panel={(id) => <SnapshotDetail id={id} />}
    create={
      <LinkButton primary href="/ec2/volumes">
        Choose a volume
      </LinkButton>
    }
    columns={[
      { id: 'size', header: 'Volume size', cell: ({ VolumeSize }) => `${VolumeSize} GiB` },
      { id: 'description', header: 'Description', cell: ({ Description }) => Description || '-' },
      {
        id: 'state',
        header: 'Snapshot status',
        cell: ({ State: state }) => <State>{state}</State>,
      },
      {
        id: 'started',
        header: 'Started',
        cell: ({ StartTime }) => formatDate(StartTime),
        sortingField: 'StartTime',
      },
    ]}
  />
);

export const KeyPairList = () => (
  <ResourceList
    kind="keyPair"
    description="For signing in to instances. AWS keeps only the public key."
    panel={(id) => <KeyPairDetail id={id} />}
    create={
      <>
        <LinkButton href="/ec2/import-key-pair">Import key pair</LinkButton>
        <CreateKeyPair primary />
      </>
    }
    columns={[
      {
        id: 'type',
        header: 'Type',
        cell: ({ KeyType }) => KeyType ?? '-',
        sortingField: 'KeyType',
      },
      { id: 'print', header: 'Fingerprint', cell: ({ KeyFingerprint }) => KeyFingerprint ?? '-' },
      { id: 'created', header: 'Created', cell: ({ CreateTime }) => formatDate(CreateTime) },
    ]}
  />
);
