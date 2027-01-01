import { volumeTypes, type InstanceTypeInfo } from '@awsome/shared';
import FormField from '@cloudscape-design/components/form-field';
import Multiselect from '@cloudscape-design/components/multiselect';
import Select from '@cloudscape-design/components/select';
import { useEc2, useInVpc, label } from '../vpc/ec2.ts';
import { TextField } from '../vpc/parts.tsx';

export type VolumeKind = 'gp3' | 'gp2' | 'io1' | 'io2' | 'st1' | 'sc1' | 'standard';
export interface Disk {
  type: VolumeKind;
  size: string;
  iops: string;
  throughput: string;
}
const number = (text: string) => (text ? Number(text) : undefined);
/** The request fields of a disk, without those its type does not have. */
export function diskInput({ type, iops, throughput }: Disk) {
  const limits = volumeTypes.find(({ value }) => value === type)!;
  return {
    VolumeType: type,
    ...(limits.iops && iops && { Iops: Number(iops) }),
    ...(limits.throughput && throughput && { Throughput: Number(throughput) }),
  };
}
export const sizeInput = ({ size }: Disk) => number(size);

interface DiskProps {
  disk: Disk;
  onChange: (disk: Disk) => void;
  error: string | undefined;
  field: string | undefined;
  /** What the size says when it is left empty. */
  sizeHint?: string;
}
export function DiskFields({ disk, onChange, error, field, sizeHint }: DiskProps) {
  const type = volumeTypes.find(({ value }) => value === disk.type)!;
  const range = ([min, max]: [number, number], unit: string) =>
    `From ${min.toLocaleString('en-US')} to ${max.toLocaleString('en-US')}${unit}.`;
  return (
    <>
      <FormField label="Volume type">
        <Select
          options={volumeTypes.map(({ value, label: text }) => ({ value, label: text }))}
          selectedOption={{ value: type.value, label: type.label }}
          onChange={({ detail }) => {
            const next = volumeTypes.find(({ value }) => value === detail.selectedOption.value)!;
            onChange({
              ...disk,
              type: next.value as VolumeKind,
              // AWS has a default only for gp3. The other types need a choice.
              iops: next.value === 'gp3' ? '3000' : '',
              throughput: next.value === 'gp3' ? '125' : '',
            });
          }}
        />
      </FormField>
      <TextField
        number
        title="Size (GiB)"
        value={disk.size}
        onChange={(size) => onChange({ ...disk, size })}
        constraint={`${range(type.size, ' GiB')}${sizeHint ? ` ${sizeHint}` : ''}`}
        error={/Size/.test(field ?? '') ? error : undefined}
      />
      {type.iops && (
        <TextField
          number
          title="IOPS"
          value={disk.iops}
          onChange={(iops) => onChange({ ...disk, iops })}
          constraint={range(type.iops, '')}
          error={field === 'Iops' ? error : undefined}
        />
      )}
      {type.throughput && (
        <TextField
          number
          title="Throughput (MiB/s)"
          value={disk.throughput}
          onChange={(throughput) => onChange({ ...disk, throughput })}
          constraint={range(type.throughput, '')}
          error={field === 'Throughput' ? error : undefined}
        />
      )}
    </>
  );
}

const memory = ({ MemoryInfo }: InstanceTypeInfo) =>
  MemoryInfo ? `${MemoryInfo.SizeInMiB / 1024} GiB memory` : '';

interface TypeProps {
  value: string;
  onChange: (type: string) => void;
  /** Only types that can run this architecture. */
  architecture: string | undefined;
  error?: string | undefined;
}
export function InstanceTypeField({ value, onChange, architecture, error }: TypeProps) {
  const query = useEc2('DescribeInstanceTypes', {});
  const options = (query.data?.InstanceTypes ?? [])
    .filter(
      ({ ProcessorInfo }) =>
        !architecture || ProcessorInfo?.SupportedArchitectures?.includes(architecture),
    )
    .map((type) => ({
      value: type.InstanceType,
      label: type.InstanceType,
      description: [`${type.VCpuInfo?.DefaultVCpus ?? '?'} vCPU`, memory(type)].join(', '),
    }));
  return (
    <FormField label="Instance type" errorText={error ?? query.error?.message}>
      <Select
        options={options}
        selectedOption={options.find((option) => option.value === value) ?? null}
        onChange={({ detail }) => onChange(detail.selectedOption.value!)}
        placeholder="Choose an instance type"
        filteringType="auto"
        filteringAriaLabel="Find instance types"
        statusType={query.isPending ? 'loading' : 'finished'}
        loadingText="Loading instance types"
        empty="No instance types"
      />
    </FormField>
  );
}

interface GroupsProps {
  vpcId: string | undefined;
  value: string[];
  onChange: (groups: string[]) => void;
  error: string | undefined;
}
export function GroupsField({ vpcId, value, onChange, error }: GroupsProps) {
  const groups = useInVpc('securityGroup', vpcId ?? '');
  const options = (groups.data ?? []).map((group) => ({ value: group.Id, label: label(group) }));
  return (
    <FormField label="Security groups" errorText={error ?? groups.error?.message}>
      <Multiselect
        options={options}
        selectedOptions={options.filter((option) => value.includes(option.value))}
        onChange={({ detail }) => onChange(detail.selectedOptions.map((option) => option.value!))}
        placeholder="Choose security groups"
        filteringType="auto"
        filteringAriaLabel="Find security groups"
        deselectAriaLabel={(option) => `Remove ${option.label}`}
        statusType={groups.isPending ? 'loading' : 'finished'}
        loadingText="Loading security groups"
        empty="No security groups"
      />
    </FormField>
  );
}
