import { ec2Inputs, type Ec2Outputs } from '@awsome/shared';
import Alert from '@cloudscape-design/components/alert';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import Checkbox from '@cloudscape-design/components/checkbox';
import ColumnLayout from '@cloudscape-design/components/column-layout';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import ExpandableSection from '@cloudscape-design/components/expandable-section';
import Form from '@cloudscape-design/components/form';
import FormField from '@cloudscape-design/components/form-field';
import Grid from '@cloudscape-design/components/grid';
import Header from '@cloudscape-design/components/header';
import SegmentedControl from '@cloudscape-design/components/segmented-control';
import SpaceBetween from '@cloudscape-design/components/space-between';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { callAws } from '../../api.ts';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { Load } from '../../Load.tsx';
import { pathOf, useEc2, useRunner } from './ec2.ts';
import { LinkButton, ResourceLink, Stack, Tenancy, TextField } from './parts.tsx';
import {
  fillIds,
  natZones,
  newId,
  planSubnets,
  planVpc,
  subnetProblems,
  type Layout,
  type PlanStep,
} from './vpcPlan.ts';

const cidrProblem = (CidrBlock: string) =>
  ec2Inputs.CreateVpc.shape.CidrBlock.safeParse(CidrBlock).error?.issues[0]?.message;

export function VpcAndMore({ choice }: { choice: ReactNode }) {
  const [plan, setPlan] = useState<PlanStep[]>();
  const zones = useEc2('DescribeAvailabilityZones', {});
  if (plan) return <Progress plan={plan} />;
  return (
    <Load query={zones} what="Availability Zones">
      {({ AvailabilityZones = [] }) => (
        <LayoutForm
          choice={choice}
          zones={AvailabilityZones.map(({ ZoneName }) => ZoneName)}
          onCreate={setPlan}
        />
      )}
    </Load>
  );
}

interface LayoutFormProps {
  choice: ReactNode;
  zones: string[];
  onCreate: (plan: PlanStep[]) => void;
}
function LayoutForm({ choice, zones, onCreate }: LayoutFormProps) {
  const navigate = useNavigate();
  const [submitted, setSubmitted] = useState(false);
  // The values of the example in the AWS documentation, without the NAT gateways, which cost money.
  const [layout, setLayout] = useState<Layout>({
    prefix: 'project',
    cidr: '10.0.0.0/16',
    tenancy: 'default',
    zones: zones.slice(0, 2),
    publicSubnets: Math.min(2, zones.length),
    privateSubnets: Math.min(2, zones.length),
    nat: 'none',
    dnsSupport: true,
    dnsHostnames: true,
    ranges: {},
  });
  const edit = (change: Partial<Layout>) => setLayout({ ...layout, ...change });
  const subnets = planSubnets(layout);
  const badCidr = cidrProblem(layout.cidr);
  const badPrefix =
    layout.prefix.length > 200 ? 'The name must be at most 200 characters.' : undefined;
  const badSubnets = badCidr ? {} : subnetProblems(layout, cidrProblem);
  const count = layout.zones.length;
  const setZones = (next: number) =>
    edit({
      zones: zones.slice(0, next),
      publicSubnets: layout.publicSubnets && next,
      privateSubnets: (layout.privateSubnets / count) * next,
      ranges: {},
    });

  return (
    <ContentLayout header={<Header variant="h1">Create VPC</Header>}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(true);
          if (!badCidr && !badPrefix && !Object.keys(badSubnets).length) onCreate(planVpc(layout));
        }}
      >
        <Form
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button formAction="none" variant="link" onClick={() => void navigate('/vpc/vpcs')}>
                Cancel
              </Button>
              <Button variant="primary">Create VPC</Button>
            </SpaceBetween>
          }
        >
          <Grid
            gridDefinition={[
              { colspan: { default: 12, s: 5 } },
              { colspan: { default: 12, s: 7 } },
            ]}
          >
            <Container header={<Header variant="h2">VPC settings</Header>}>
              <Stack>
                {choice}
                <TextField
                  title="Name tag auto-generation"
                  description="Every resource gets a name that begins with this. Leave it empty for no names."
                  value={layout.prefix}
                  onChange={(prefix) => edit({ prefix })}
                  error={badPrefix}
                />
                <TextField
                  title="IPv4 CIDR block"
                  value={layout.cidr}
                  onChange={(cidr) => edit({ cidr: cidr.trim(), ranges: {} })}
                  constraint="The size must be between /16 and /28."
                  error={submitted ? badCidr : undefined}
                />
                <Tenancy value={layout.tenancy} onChange={(tenancy) => edit({ tenancy })} />
                <Choice
                  label="Number of Availability Zones (AZs)"
                  value={count}
                  options={[1, 2, 3].filter((number) => number <= zones.length)}
                  onChange={setZones}
                />
                <Choice
                  label="Number of public subnets"
                  value={layout.publicSubnets}
                  options={[0, count]}
                  onChange={(publicSubnets) =>
                    edit({
                      publicSubnets,
                      ranges: {},
                      // A NAT gateway needs a public subnet to sit in.
                      ...(!publicSubnets && { nat: 'none' }),
                    })
                  }
                />
                <Choice
                  label="Number of private subnets"
                  value={layout.privateSubnets}
                  options={[0, count, count * 2]}
                  onChange={(privateSubnets) => edit({ privateSubnets, ranges: {} })}
                />
                {subnets.length > 0 && !badCidr && (
                  <ExpandableSection
                    headerText="Customize subnet CIDR blocks"
                    {...(submitted && Object.keys(badSubnets).length && { expanded: true })}
                  >
                    <SpaceBetween size="s">
                      {subnets.map(({ key, label, zone, cidr }) => (
                        <TextField
                          key={key}
                          title={`${label} in ${zone}`}
                          value={cidr}
                          onChange={(range) =>
                            edit({ ranges: { ...layout.ranges, [key]: range.trim() } })
                          }
                          error={badSubnets[key]}
                        />
                      ))}
                    </SpaceBetween>
                  </ExpandableSection>
                )}
                <FormField
                  label="NAT gateways"
                  description="Let private subnets reach the internet. On AWS each one costs money."
                  constraintText={!layout.publicSubnets && 'Needs a public subnet.'}
                >
                  <SegmentedControl
                    label="NAT gateways"
                    selectedId={layout.nat}
                    onChange={({ detail }) => edit({ nat: detail.selectedId as 'none' })}
                    options={[
                      { id: 'none', text: 'None' },
                      { id: 'one', text: 'In 1 AZ', disabled: !layout.publicSubnets },
                      { id: 'each', text: '1 per AZ', disabled: !layout.publicSubnets },
                    ]}
                  />
                </FormField>
                <FormField label="DNS options">
                  <Checkbox
                    checked={layout.dnsHostnames}
                    onChange={({ detail }) => edit({ dnsHostnames: detail.checked })}
                  >
                    Enable DNS hostnames
                  </Checkbox>
                  <Checkbox
                    checked={layout.dnsSupport}
                    onChange={({ detail }) => edit({ dnsSupport: detail.checked })}
                  >
                    Enable DNS resolution
                  </Checkbox>
                </FormField>
              </Stack>
            </Container>
            <Preview layout={layout} />
          </Grid>
        </Form>
      </form>
    </ContentLayout>
  );
}

interface ChoiceProps {
  label: string;
  value: number;
  options: number[];
  onChange: (value: number) => void;
}
const Choice = ({ label, value, options, onChange }: ChoiceProps) => (
  <FormField label={label}>
    <SegmentedControl
      label={label}
      selectedId={String(value)}
      onChange={({ detail }) => onChange(Number(detail.selectedId))}
      options={options.map((option) => ({ id: String(option), text: String(option) }))}
    />
  </FormField>
);

/** What will be created, in the columns that traffic passes: VPC, subnets, tables, gateways. */
function Preview({ layout }: { layout: Layout }) {
  const subnets = planSubnets(layout);
  const name = (text: string) => (layout.prefix ? `${layout.prefix}-${text}` : text);
  const gateways = [
    ...(layout.publicSubnets ? [name('igw')] : []),
    ...natZones(layout).map((zone) => name(`nat-${zone}`)),
  ];
  const natOf = (zone: string) =>
    natZones(layout).length ? name(`nat-${layout.nat === 'each' ? zone : layout.zones[0]}`) : '';
  return (
    <Container
      header={
        <Header variant="h2" description="What will be created, and where traffic goes.">
          Preview
        </Header>
      }
    >
      <ColumnLayout columns={4} variant="text-grid" minColumnWidth={130}>
        <Group title="VPC">
          <Item name={name('vpc')}>{layout.cidr}</Item>
        </Group>
        <Group title={`Subnets (${subnets.length})`}>
          {layout.zones.map((zone) => (
            <SpaceBetween key={zone} size="xxs">
              <Box variant="small">{zone}</Box>
              {subnets
                .filter((subnet) => subnet.zone === zone)
                .map(({ key, cidr }) => (
                  <Item key={key} name={name(`subnet-${key}-${zone}`)}>
                    {cidr || 'No room'}
                  </Item>
                ))}
            </SpaceBetween>
          ))}
        </Group>
        <Group title={`Route tables (${(layout.publicSubnets ? 1 : 0) + layout.privateSubnets})`}>
          {layout.publicSubnets > 0 && <Item name={name('rtb-public')}>to {name('igw')}</Item>}
          {subnets
            .filter((subnet) => !subnet.public)
            .map(({ key, zone }) => (
              <Item key={key} name={name(`rtb-${key}-${zone}`)}>
                {natOf(zone) ? `to ${natOf(zone)}` : 'Only inside the VPC'}
              </Item>
            ))}
        </Group>
        <Group title={`Gateways (${gateways.length})`}>
          {gateways.map((gateway) => (
            <Item key={gateway} name={gateway} />
          ))}
        </Group>
      </ColumnLayout>
    </Container>
  );
}
const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <SpaceBetween size="s">
    <Box variant="h3">{title}</Box>
    {children}
  </SpaceBetween>
);
const Item = ({ name, children }: { name: string; children?: ReactNode }) => (
  <div style={{ overflowWrap: 'anywhere' }}>
    <b>{name}</b>
    {children && (
      <Box variant="small" display="block">
        {children}
      </Box>
    )}
  </div>
);

/** Creates everything step by step. After a failure it goes on from the step that failed. */
function Progress({ plan }: { plan: PlanStep[] }) {
  const { region, key } = useRunner();
  const queryClient = useQueryClient();
  // The steps belong to the Region the page started in, even if another is chosen meanwhile.
  const [startRegion] = useState(region);
  const [done, setDone] = useState(0);
  const [ids, setIds] = useState<Record<string, string>>({});
  const run = useMutation({
    mutationFn: async () => {
      const known = { ...ids };
      for (const [index, step] of plan.entries()) {
        if (index < done) continue;
        const { operation, creates } = step;
        const input = fillIds(step.input, known);
        const call = () => callAws('ec2', operation, startRegion, input);
        const result = await (step.wait ? untilReady(call) : call());
        if (creates) known[creates.key] = newId(operation, result);
        setIds({ ...known });
        setDone(index + 1);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  const { mutate } = run;
  useEffect(() => {
    // Started by the timer, so that React's double mount in development starts it only once.
    const timer = setTimeout(() => mutate());
    return () => clearTimeout(timer);
  }, [mutate]);

  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          actions={
            ids.vpc && !run.isPending ? (
              <LinkButton primary href={`${pathOf('vpc', ids.vpc)}?tab=map`}>
                View VPC
              </LinkButton>
            ) : undefined
          }
        >
          Create VPC resources
        </Header>
      }
    >
      <SpaceBetween size="l">
        {run.isSuccess && (
          <Alert type="success" header="Successfully created the VPC and its resources" />
        )}
        {run.isError && (
          <ErrorAlert
            header={`Stopped at "${plan[done]?.text}"`}
            error={run.error}
            action={<Button onClick={() => mutate()}>Continue</Button>}
          >
            What is listed as done exists. Continuing starts at the step that failed.
          </ErrorAlert>
        )}
        <Container
          header={
            <Header variant="h2" counter={`(${done}/${plan.length})`}>
              Details
            </Header>
          }
        >
          <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {plan.map(({ text, creates }, index) => {
              const id = creates && ids[creates.key];
              const status =
                index < done
                  ? 'success'
                  : index > done
                    ? 'pending'
                    : run.isError
                      ? 'error'
                      : 'in-progress';
              return (
                <li key={text}>
                  <StatusIndicator type={status}>{text}</StatusIndicator>{' '}
                  {id && creates.kind !== 'address' ? (
                    <ResourceLink kind={creates.kind} id={id} />
                  ) : (
                    id
                  )}
                </li>
              );
            })}
          </ol>
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

/** AWS needs a few minutes for a NAT gateway. */
async function untilReady(read: () => Promise<unknown>) {
  for (let tries = 0; tries < 120; tries++) {
    const gateway = ((await read()) as Ec2Outputs['DescribeNatGateways']).NatGateways?.[0];
    if (gateway?.State === 'available') return gateway;
    if (gateway && gateway.State !== 'pending') {
      throw new Error(gateway.FailureMessage ?? `The NAT gateway is ${gateway.State}.`);
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  throw new Error('The NAT gateway was not ready after 6 minutes.');
}
