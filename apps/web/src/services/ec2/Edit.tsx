import type { Ec2Outputs } from '@awsome/shared';
import Checkbox from '@cloudscape-design/components/checkbox';
import FormField from '@cloudscape-design/components/form-field';
import Select from '@cloudscape-design/components/select';
import Textarea from '@cloudscape-design/components/textarea';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { Load } from '../../Load.tsx';
import { EditTags } from '../vpc/Edit.tsx';
import {
  command,
  kinds,
  pathOf,
  useEc2,
  useResource,
  type Kind,
  type Resource,
} from '../vpc/ec2.ts';
import { Pick, Stack, TextField, useNameAndTags, VpcForm } from '../vpc/parts.tsx';
import {
  DiskFields,
  diskInput,
  GroupsField,
  InstanceTypeField,
  sizeInput,
  type Disk,
  type VolumeKind,
} from './fields.tsx';

const nothing = 'Nothing has changed.';

export const InstanceTags = () => <EditTags kind="instance" />;
export const ImageTags = () => <EditTags kind="image" />;
export const VolumeTags = () => <EditTags kind="volume" />;
export const SnapshotTags = () => <EditTags kind="snapshot" />;
export const KeyPairTags = () => <EditTags kind="keyPair" />;

interface OneProps<K extends Kind> {
  kind: K;
  form: (props: { item: Resource<K> }) => React.JSX.Element;
}
/** Loads what the address names before its form starts. */
function One<K extends Kind>({ kind, form: Form }: OneProps<K>) {
  const id = useParams().id!;
  const { singular } = kinds[kind];
  return (
    <Load query={useResource(kind, id)} what={singular} fresh>
      {(item) => (item ? <Form item={item} /> : <>There is no {singular} with this ID.</>)}
    </Load>
  );
}

export const ChangeType = () => <One kind="instance" form={TypeForm} />;
function TypeForm({ item }: { item: Resource<'instance'> }) {
  const [type, setType] = useState(item.InstanceType);
  return (
    <VpcForm
      title="Change instance type"
      description={`For instance ${item.Id}. It must be stopped.`}
      commands={
        item.State.Name !== 'stopped'
          ? 'Stop the instance first.'
          : type === item.InstanceType
            ? nothing
            : [
                command('ModifyInstanceAttribute', {
                  InstanceId: item.Id,
                  InstanceType: { Value: type },
                }),
              ]
      }
      success={`Successfully changed the instance type to ${type}.`}
      returnTo={pathOf('instance', item.Id)}
    >
      {(error) => (
        <InstanceTypeField
          value={type}
          onChange={setType}
          architecture={item.Architecture}
          error={error}
        />
      )}
    </VpcForm>
  );
}

export const ChangeGroups = () => <One kind="instance" form={GroupsForm} />;
function GroupsForm({ item }: { item: Resource<'instance'> }) {
  const before = item.SecurityGroups?.map(({ GroupId }) => GroupId) ?? [];
  const [groups, setGroups] = useState(before);
  const same = groups.length === before.length && groups.every((id) => before.includes(id));
  return (
    <VpcForm
      title="Change security groups"
      description={`For instance ${item.Id}`}
      commands={
        same
          ? nothing
          : [command('ModifyInstanceAttribute', { InstanceId: item.Id, Groups: groups })]
      }
      success="Successfully changed the security groups."
      returnTo={`${pathOf('instance', item.Id)}?tab=security`}
    >
      {(error) => (
        <GroupsField vpcId={item.VpcId} value={groups} onChange={setGroups} error={error} />
      )}
    </VpcForm>
  );
}

export const CreateImage = () => <One kind="instance" form={ImageForm} />;
function ImageForm({ item }: { item: Resource<'instance'> }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [reboot, setReboot] = useState(true);
  return (
    <VpcForm
      title="Create image"
      description={`An AMI of instance ${item.Id}, from which others can be launched.`}
      submitText="Create image"
      commands={[
        command('CreateImage', {
          InstanceId: item.Id,
          Name: name,
          ...(description && { Description: description }),
          NoReboot: !reboot,
        }),
      ]}
      success={`Successfully created the image "${name}".`}
      returnTo="/ec2/images"
      cancelTo={pathOf('instance', item.Id)}
    >
      {(error, field) => (
        <Stack>
          <TextField
            title="Image name"
            value={name}
            onChange={setName}
            constraint="From 3 to 128 characters. You cannot change it later."
            error={field === 'Name' ? error : undefined}
          />
          <TextField
            title="Image description - optional"
            value={description}
            onChange={setDescription}
            error={field === 'Description' ? error : undefined}
          />
          <Checkbox
            checked={reboot}
            onChange={({ detail }) => setReboot(detail.checked)}
            description="Without it, files that are being written may be incomplete in the image."
          >
            Reboot instance
          </Checkbox>
        </Stack>
      )}
    </VpcForm>
  );
}

/** From nothing, or from the snapshot in the address. */
export function CreateVolume() {
  const snapshot = useParams().id;
  const [disk, setDisk] = useState<Disk>({
    type: 'gp3',
    size: '',
    iops: '3000',
    throughput: '125',
  });
  const [zone, setZone] = useState('');
  const zones = useEc2('DescribeAvailabilityZones', {});
  const options = (zones.data?.AvailabilityZones ?? []).map(({ ZoneName }) => ({
    value: ZoneName,
    label: ZoneName,
  }));
  const tags = useNameAndTags('volume');
  const size = sizeInput(disk);
  return (
    <VpcForm
      title="Create volume"
      {...(snapshot && { description: `From snapshot ${snapshot}` })}
      submitText="Create volume"
      commands={[
        command('CreateVolume', {
          ...diskInput(disk),
          ...(size !== undefined && { Size: size }),
          ...(snapshot && { SnapshotId: snapshot }),
          AvailabilityZone: zone,
          ...tags.input,
        }),
      ]}
      success="Successfully created the volume."
      returnTo="/ec2/volumes"
      resultPath={(result) => pathOf('volume', (result as Ec2Outputs['CreateVolume']).VolumeId)}
    >
      {(error, field) => (
        <Stack>
          {tags.nameField}
          <DiskFields
            disk={disk}
            onChange={setDisk}
            error={error}
            field={field}
            {...(snapshot && { sizeHint: 'Leave empty for the size of the snapshot.' })}
          />
          <FormField
            label="Availability Zone"
            description="A volume can be attached only to instances in the same zone."
            errorText={field === 'AvailabilityZone' ? error : zones.error?.message}
          >
            <Select
              options={options}
              selectedOption={options.find(({ value }) => value === zone) ?? null}
              onChange={({ detail }) => setZone(detail.selectedOption.value!)}
              placeholder="Choose an Availability Zone"
            />
          </FormField>
          {tags.tagsField(error !== undefined)}
        </Stack>
      )}
    </VpcForm>
  );
}

export const ModifyVolume = () => <One kind="volume" form={ModifyForm} />;
function ModifyForm({ item }: { item: Resource<'volume'> }) {
  const before: Disk = {
    type: item.VolumeType as VolumeKind,
    size: String(item.Size),
    iops: String(item.Iops ?? ''),
    throughput: String(item.Throughput ?? ''),
  };
  const [disk, setDisk] = useState(before);
  const size = sizeInput(disk);
  const commands =
    JSON.stringify(disk) === JSON.stringify(before)
      ? nothing
      : size !== undefined && size < item.Size
        ? 'A volume cannot become smaller.'
        : [
            command('ModifyVolume', {
              VolumeId: item.Id,
              ...diskInput(disk),
              ...(size !== undefined && { Size: size }),
            }),
          ];
  return (
    <VpcForm
      title="Modify volume"
      description={`For volume ${item.Id}. After making it larger, also extend its file system in the instance.`}
      commands={commands}
      success="Successfully modified the volume."
      returnTo={pathOf('volume', item.Id)}
    >
      {(error, field) => (
        <Stack>
          <DiskFields
            disk={disk}
            onChange={setDisk}
            error={error}
            field={typeof commands === 'string' ? 'Size' : field}
          />
        </Stack>
      )}
    </VpcForm>
  );
}

export const CreateSnapshot = () => <One kind="volume" form={SnapshotForm} />;
function SnapshotForm({ item }: { item: Resource<'volume'> }) {
  const [description, setDescription] = useState('');
  const tags = useNameAndTags('snapshot');
  return (
    <VpcForm
      title="Create snapshot"
      description={`A copy of volume ${item.Id}`}
      submitText="Create snapshot"
      commands={[
        command('CreateSnapshot', {
          VolumeId: item.Id,
          ...(description && { Description: description }),
          ...tags.input,
        }),
      ]}
      success="Successfully created the snapshot."
      returnTo="/ec2/snapshots"
      cancelTo={pathOf('volume', item.Id)}
    >
      {(error, field) => (
        <Stack>
          {tags.nameField}
          <TextField
            title="Description - optional"
            value={description}
            onChange={setDescription}
            error={field === 'Description' ? error : undefined}
          />
          {tags.tagsField(error !== undefined)}
        </Stack>
      )}
    </VpcForm>
  );
}

const alive = ({ State }: Resource<'instance'>) => /^(running|stopped)$/.test(State.Name);

export const AttachVolume = () => <One kind="volume" form={AttachForm} />;
function AttachForm({ item }: { item: Resource<'volume'> }) {
  const [instance, setInstance] = useState('');
  const [device, setDevice] = useState('/dev/sdf');
  return (
    <VpcForm
      title="Attach volume"
      description={`For volume ${item.Id} in ${item.AvailabilityZone}`}
      submitText="Attach volume"
      commands={[
        command('AttachVolume', { VolumeId: item.Id, InstanceId: instance, Device: device }),
      ]}
      success="Successfully attached the volume."
      returnTo={pathOf('volume', item.Id)}
    >
      {(error, field) => (
        <Stack>
          <Pick
            kind="instance"
            value={instance}
            onChange={setInstance}
            accept={(one: Resource<'instance'>) =>
              alive(one) && one.Placement?.AvailabilityZone === item.AvailabilityZone
            }
            description="Instances in the zone of the volume."
            error={field === 'InstanceId' ? error : undefined}
          />
          <TextField
            title="Device name"
            value={device}
            onChange={setDevice}
            constraint="For data volumes of Linux instances, such as /dev/sdf to /dev/sdp."
            error={field === 'Device' ? error : undefined}
          />
        </Stack>
      )}
    </VpcForm>
  );
}

export function ImportKeyPair() {
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  return (
    <VpcForm
      title="Import key pair"
      description="Uses a key pair you already have. AWS gets only the public key."
      submitText="Import key pair"
      commands={[command('ImportKeyPair', { KeyName: name, PublicKeyMaterial: key })]}
      success={`Successfully imported the key pair "${name}".`}
      returnTo="/ec2/key-pairs"
    >
      {(error, field) => (
        <Stack>
          <TextField
            title="Key pair name"
            value={name}
            onChange={setName}
            error={field === 'KeyName' ? error : undefined}
          />
          <FormField
            label="Public key"
            constraintText="The content of a file such as id_ed25519.pub."
            errorText={field === 'PublicKeyMaterial' ? error : undefined}
          >
            <Textarea
              value={key}
              onChange={({ detail }) => setKey(detail.value)}
              spellcheck={false}
            />
          </FormField>
        </Stack>
      )}
    </VpcForm>
  );
}

export function AssociateAddress() {
  const address = useSearchParams()[0].get('address') ?? '';
  const [instance, setInstance] = useState('');
  return (
    <VpcForm
      title="Associate Elastic IP address"
      description={`For address ${address}`}
      submitText="Associate"
      commands={[command('AssociateAddress', { AllocationId: address, InstanceId: instance })]}
      success="Successfully associated the Elastic IP address."
      returnTo="/vpc/elastic-ips"
    >
      {(error) => (
        <Pick
          kind="instance"
          value={instance}
          onChange={setInstance}
          accept={alive}
          error={error}
        />
      )}
    </VpcForm>
  );
}
