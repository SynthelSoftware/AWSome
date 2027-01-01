import { ec2Inputs, toBase64, type Ec2Input } from '@awsome/shared';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import Checkbox from '@cloudscape-design/components/checkbox';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import ExpandableSection from '@cloudscape-design/components/expandable-section';
import Form from '@cloudscape-design/components/form';
import FormField from '@cloudscape-design/components/form-field';
import Grid from '@cloudscape-design/components/grid';
import Header from '@cloudscape-design/components/header';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import RadioGroup from '@cloudscape-design/components/radio-group';
import Select from '@cloudscape-design/components/select';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Textarea from '@cloudscape-design/components/textarea';
import Tiles from '@cloudscape-design/components/tiles';
import { useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Load } from '../../Load.tsx';
import { label, pathOf, useInVpc, useResources, type Resource } from '../vpc/ec2.ts';
import { Pick, Stack, TextField } from '../vpc/parts.tsx';
import { Progress } from '../vpc/Progress.tsx';
import type { PlanStep } from '../vpc/vpcPlan.ts';
import {
  DiskFields,
  diskInput,
  GroupsField,
  InstanceTypeField,
  sizeInput,
  type Disk,
  type VolumeKind,
} from './fields.tsx';
import { CreateKeyPair } from './KeyPair.tsx';

export function LaunchInstance() {
  const [plan, setPlan] = useState<PlanStep[]>();
  const images = useResources('image');
  const vpcs = useResources('vpc');
  if (plan) {
    return (
      <Progress
        plan={plan}
        title="Launch an instance"
        success="Successfully started the launch"
        result={(ids) =>
          ids.instance && { text: 'View instance', href: pathOf('instance', ids.instance) }
        }
      />
    );
  }
  return (
    <Load query={images} what="AMIs">
      {(all) => (
        <Load query={vpcs} what="VPCs">
          {(networks) => <LaunchForm images={all} vpcs={networks} onLaunch={setPlan} />}
        </Load>
      )}
    </Load>
  );
}

const systems: [name: string, pattern: RegExp][] = [
  ['Amazon Linux', /^(amzn|al20)/],
  ['Ubuntu', /^ubuntu/],
  ['Windows', /^Windows/],
  ['Red Hat', /^RHEL/],
  ['SUSE Linux', /suse/i],
  ['Debian', /^debian/],
  ['Alpine', /^alpine/],
];
/** The operating system of an image. AWSome's user made those without an owner's name. */
function systemOf(image: Resource<'image'>) {
  if (!image.ImageOwnerAlias && !image.Public) return 'My AMIs';
  return systems.find(([, pattern]) => pattern.test(image.Name))?.[0] ?? 'Other';
}

const access = [
  { port: 22, label: 'Allow SSH traffic from anywhere', name: 'SSH' },
  { port: 3389, label: 'Allow RDP traffic from anywhere', name: 'RDP' },
  { port: 443, label: 'Allow HTTPS traffic from the internet', name: 'HTTPS' },
  { port: 80, label: 'Allow HTTP traffic from the internet', name: 'HTTP' },
];

interface FormProps {
  images: Resource<'image'>[];
  vpcs: Resource<'vpc'>[];
  onLaunch: (plan: PlanStep[]) => void;
}
function LaunchForm({ images, vpcs, onLaunch }: FormProps) {
  const navigate = useNavigate();
  const wanted = useSearchParams()[0].get('ami');
  const first = images.find(({ Id }) => Id === wanted) ?? images[0];
  const diskOf = (image: Resource<'image'> | undefined): Disk => {
    const ebs = image?.BlockDeviceMappings?.[0]?.Ebs;
    const type = (ebs?.VolumeType ?? 'gp3') as VolumeKind;
    return {
      type,
      size: String(ebs?.VolumeSize ?? 8),
      iops: type === 'gp3' ? '3000' : '',
      throughput: type === 'gp3' ? '125' : '',
    };
  };
  const [submitted, setSubmitted] = useState(false);
  const [name, setName] = useState('');
  const [image, setImage] = useState(first);
  const [type, setType] = useState('t3.micro');
  const [keyName, setKeyName] = useState<string>();
  const [vpcId, setVpcId] = useState(
    (vpcs.find(({ IsDefault }) => IsDefault) ?? vpcs[0])?.Id ?? '',
  );
  const [chosenSubnet, setSubnet] = useState('');
  const [chosenPublic, setPublic] = useState<boolean>();
  const [firewall, setFirewall] = useState('new');
  const [groups, setGroups] = useState<string[]>([]);
  // AWS opens SSH, or RDP for Windows, in the group it creates.
  const windows = image ? systemOf(image) === 'Windows' : false;
  const [openPorts, setOpenPorts] = useState<number[]>();
  const ports = openPorts ?? [windows ? 3389 : 22];
  const [groupName] = useState(
    () => `launch-wizard-${new Date().toISOString().slice(0, 19).replace(/\D/g, '')}`,
  );
  const [disk, setDisk] = useState(() => diskOf(first));
  const [shutdown, setShutdown] = useState<'stop' | 'terminate'>('stop');
  const [userData, setUserData] = useState('');
  const [count, setCount] = useState('1');

  const keys = useResources('keyPair');
  const subnets = useInVpc('subnet', vpcId);
  const subnet = subnets.data?.find(({ Id }) => Id === chosenSubnet) ?? subnets.data?.[0];
  // AWS starts with what the subnet does for new instances.
  const isPublic = chosenPublic ?? subnet?.MapPublicIpOnLaunch ?? false;

  const input: Ec2Input<'RunInstances'> = {
    ImageId: image?.Id ?? '',
    InstanceType: type,
    MinCount: 1,
    MaxCount: count ? Number(count) : Number.NaN,
    ...(keyName && { KeyName: keyName }),
    NetworkInterfaces: [
      {
        DeviceIndex: 0,
        SubnetId: subnet?.Id ?? '',
        AssociatePublicIpAddress: isPublic,
        Groups: firewall === 'new' ? ['$group'] : groups,
      },
    ],
    BlockDeviceMappings: [
      {
        DeviceName: image?.RootDeviceName ?? '/dev/xvda',
        Ebs: {
          ...diskInput(disk),
          VolumeSize: sizeInput(disk) ?? Number.NaN,
          DeleteOnTermination: true,
        },
      },
    ],
    InstanceInitiatedShutdownBehavior: shutdown,
    ...(userData && { UserData: toBase64(userData) }),
    ...(name && {
      TagSpecifications: [{ ResourceType: 'instance', Tags: [{ Key: 'Name', Value: name }] }],
    }),
  };
  // All or none of them start, as in the AWS console.
  if (input.MaxCount > 0) input.MinCount = input.MaxCount;
  const issue = ec2Inputs.RunInstances.safeParse({
    ...input,
    NetworkInterfaces: [
      {
        ...input.NetworkInterfaces[0]!,
        // The real ID exists only after the group was created.
        ...(firewall === 'new' && { Groups: ['sg-00000000'] }),
      },
    ],
  }).error?.issues[0];
  const noKey = keyName === undefined ? 'Choose a key pair, or proceed without one.' : undefined;
  const error = submitted ? issue?.message : undefined;
  const path = issue?.path.join('.') ?? '';
  const errorAt = (pattern: RegExp) => (pattern.test(path) ? error : undefined);

  const launch = () => {
    const steps: PlanStep[] = [];
    if (firewall === 'new') {
      steps.push({
        text: 'Create security group',
        operation: 'CreateSecurityGroup',
        input: { GroupName: groupName, Description: 'Created by the launch page', VpcId: vpcId },
        creates: { key: 'group', kind: 'securityGroup' },
      });
      if (ports.length) {
        steps.push({
          text: 'Add inbound rules',
          operation: 'AuthorizeSecurityGroupIngress',
          input: {
            GroupId: '$group',
            IpPermissions: ports.map((port) => ({
              IpProtocol: 'tcp',
              FromPort: port,
              ToPort: port,
              IpRanges: [{ CidrIp: '0.0.0.0/0' }],
            })),
          },
        });
      }
    }
    steps.push({
      text: input.MaxCount === 1 ? 'Launch instance' : `Launch ${input.MaxCount} instances`,
      operation: 'RunInstances',
      input,
      creates: { key: 'instance', kind: 'instance' },
    });
    onLaunch(steps);
  };

  const system = image && systemOf(image);
  const choices = [...new Set(images.map(systemOf))];
  const ofSystem = images.filter((one) => systemOf(one) === system);
  const choose = (next: Resource<'image'> | undefined) => {
    setImage(next);
    setDisk(diskOf(next));
    setOpenPorts(undefined);
    // An instance type runs only one kind of processor.
    if (next?.Architecture !== image?.Architecture) {
      setType(next?.Architecture === 'arm64' ? 't4g.micro' : 't3.micro');
    }
  };
  const keyOptions = [
    { value: '', label: 'Proceed without a key pair (Not recommended)' },
    ...(keys.data ?? []).map(({ KeyName }) => ({ value: KeyName, label: KeyName })),
  ];
  const subnetOptions = (subnets.data ?? []).map((one) => ({
    value: one.Id,
    label: label(one),
    description: `${one.AvailabilityZone}, ${one.CidrBlock}`,
  }));

  return (
    <ContentLayout
      header={
        <Header variant="h1" description="Creates virtual servers that run in the emulator.">
          Launch an instance
        </Header>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(true);
          if (!issue && !noKey) launch();
        }}
      >
        <Form>
          <Grid
            gridDefinition={[
              { colspan: { default: 12, s: 8 } },
              { colspan: { default: 12, s: 4 } },
            ]}
          >
            <SpaceBetween size="l">
              <Section title="Name and tags">
                <TextField
                  title="Name"
                  value={name}
                  onChange={setName}
                  placeholder="My web server"
                  error={errorAt(/Tag/)}
                />
              </Section>
              <Section title="Application and OS Images (Amazon Machine Image)">
                <Stack>
                  <FormField label="Quick Start">
                    <Tiles
                      columns={4}
                      value={system ?? null}
                      onChange={({ detail }) =>
                        choose(images.find((one) => systemOf(one) === detail.value))
                      }
                      items={choices.map((value) => ({ value, label: value }))}
                    />
                  </FormField>
                  <FormField
                    label="Amazon Machine Image (AMI)"
                    constraintText={
                      image && `${image.Id}, ${image.Architecture ?? 'unknown architecture'}`
                    }
                    errorText={errorAt(/ImageId/)}
                  >
                    <Select
                      options={ofSystem.map((one) => ({
                        value: one.Id,
                        label: one.Name || one.Id,
                      }))}
                      selectedOption={
                        image ? { value: image.Id, label: image.Name || image.Id } : null
                      }
                      onChange={({ detail }) =>
                        choose(images.find(({ Id }) => Id === detail.selectedOption.value))
                      }
                      empty="No AMIs"
                    />
                  </FormField>
                </Stack>
              </Section>
              <Section title="Instance type">
                <InstanceTypeField
                  value={type}
                  onChange={setType}
                  architecture={image?.Architecture}
                  error={errorAt(/^InstanceType/)}
                />
              </Section>
              <Section title="Key pair (login)">
                <SpaceBetween size="xs">
                  <FormField
                    label="Key pair name"
                    description="For signing in to the instance."
                    errorText={submitted && noKey}
                  >
                    <Select
                      options={keyOptions}
                      selectedOption={
                        keyName === undefined
                          ? null
                          : (keyOptions.find(({ value }) => value === keyName) ?? {
                              value: keyName,
                              label: keyName,
                            })
                      }
                      onChange={({ detail }) => setKeyName(detail.selectedOption.value!)}
                      placeholder="Choose"
                    />
                  </FormField>
                  <CreateKeyPair onDone={setKeyName} />
                </SpaceBetween>
              </Section>
              <Section title="Network settings">
                <Stack>
                  <Pick
                    kind="vpc"
                    value={vpcId}
                    onChange={(id) => {
                      setVpcId(id);
                      setSubnet('');
                      setPublic(undefined);
                      setGroups([]);
                    }}
                    detail={(vpc: Resource<'vpc'>) =>
                      `${vpc.CidrBlock}${vpc.IsDefault ? ' (default)' : ''}`
                    }
                  />
                  <FormField label="Subnet" errorText={errorAt(/SubnetId/)}>
                    <Select
                      options={subnetOptions}
                      selectedOption={
                        subnetOptions.find(({ value }) => value === subnet?.Id) ?? null
                      }
                      onChange={({ detail }) => {
                        setSubnet(detail.selectedOption.value!);
                        setPublic(undefined);
                      }}
                      statusType={subnets.isPending ? 'loading' : 'finished'}
                      empty="This VPC has no subnets."
                    />
                  </FormField>
                  <FormField label="Auto-assign public IP">
                    <Select
                      options={onOff}
                      selectedOption={onOff[isPublic ? 0 : 1]!}
                      onChange={({ detail }) => setPublic(detail.selectedOption.value === 'on')}
                    />
                  </FormField>
                  <FormField label="Firewall (security groups)">
                    <RadioGroup
                      value={firewall}
                      onChange={({ detail }) => setFirewall(detail.value)}
                      items={[
                        { value: 'new', label: 'Create security group' },
                        { value: 'existing', label: 'Select existing security group' },
                      ]}
                    />
                  </FormField>
                  {firewall === 'new' ? (
                    <FormField
                      label="Inbound rules"
                      description={`For the new security group "${groupName}". On AWS, allow only the addresses you need.`}
                    >
                      {access
                        .filter(({ port }) => port !== (windows ? 22 : 3389))
                        .map(({ port, label: text }) => (
                          <Checkbox
                            key={port}
                            checked={ports.includes(port)}
                            onChange={({ detail }) =>
                              setOpenPorts(
                                detail.checked
                                  ? [...ports, port]
                                  : ports.filter((other) => other !== port),
                              )
                            }
                          >
                            {text}
                          </Checkbox>
                        ))}
                    </FormField>
                  ) : (
                    <GroupsField
                      vpcId={vpcId}
                      value={groups}
                      onChange={setGroups}
                      error={errorAt(/Groups/)}
                    />
                  )}
                </Stack>
              </Section>
              <Section title="Configure storage">
                <Stack>
                  <Box>Root volume, deleted when the instance is terminated.</Box>
                  <DiskFields
                    disk={disk}
                    onChange={setDisk}
                    error={error}
                    field={/^BlockDevice/.test(path) ? path.split('.').at(-1) : undefined}
                  />
                </Stack>
              </Section>
              <Container>
                <ExpandableSection
                  headerText="Advanced details"
                  {...(errorAt(/UserData/) && { expanded: true })}
                >
                  <Stack>
                    <FormField
                      label="Shutdown behavior"
                      description="What happens when the instance is shut down from inside."
                    >
                      <Select
                        options={behaviors}
                        selectedOption={behaviors.find(({ value }) => value === shutdown)!}
                        onChange={({ detail }) =>
                          setShutdown(detail.selectedOption.value as 'stop')
                        }
                      />
                    </FormField>
                    <FormField
                      label="User data - optional"
                      description="A script that runs at the first start."
                      errorText={errorAt(/UserData/)}
                      stretch
                    >
                      <Textarea
                        value={userData}
                        onChange={({ detail }) => setUserData(detail.value)}
                        placeholder="#!/bin/sh"
                        rows={6}
                        spellcheck={false}
                      />
                    </FormField>
                  </Stack>
                </ExpandableSection>
              </Container>
            </SpaceBetween>
            <div style={{ position: 'sticky', top: 80 }}>
              <Section title="Summary">
                <Stack>
                  <TextField
                    number
                    title="Number of instances"
                    value={count}
                    onChange={setCount}
                    error={errorAt(/Count/)}
                  />
                  <KeyValuePairs
                    items={[
                      { label: 'Software image (AMI)', value: image?.Name || '-' },
                      { label: 'Virtual server type', value: type },
                      {
                        label: 'Firewall (security group)',
                        value:
                          firewall === 'new'
                            ? 'New security group'
                            : `${groups.length} security groups`,
                      },
                      { label: 'Storage (volumes)', value: `1 volume, ${disk.size || '-'} GiB` },
                    ]}
                  />
                  {submitted && (issue || noKey) && (
                    <Box color="text-status-error">{noKey ?? issue?.message}</Box>
                  )}
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button
                      formAction="none"
                      variant="link"
                      onClick={() => void navigate('/ec2/instances')}
                    >
                      Cancel
                    </Button>
                    <Button variant="primary">Launch instance</Button>
                  </SpaceBetween>
                </Stack>
              </Section>
            </div>
          </Grid>
        </Form>
      </form>
    </ContentLayout>
  );
}

const onOff = [
  { value: 'on', label: 'Enable' },
  { value: 'off', label: 'Disable' },
];
const behaviors = [
  { value: 'stop', label: 'Stop' },
  { value: 'terminate', label: 'Terminate' },
];
const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <Container header={<Header variant="h2">{title}</Header>}>{children}</Container>
);
