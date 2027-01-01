import type { ElbAction, ElbInput, ElbOutputs, TargetGroup } from '@awsome/shared';
import AttributeEditor from '@cloudscape-design/components/attribute-editor';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import FormField from '@cloudscape-design/components/form-field';
import Header from '@cloudscape-design/components/header';
import Input from '@cloudscape-design/components/input';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import RadioGroup from '@cloudscape-design/components/radio-group';
import Select from '@cloudscape-design/components/select';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Textarea from '@cloudscape-design/components/textarea';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  Check,
  LinkButton,
  MultiField,
  SelectField,
  Stack,
  TextField,
  toNumber,
  useTags,
} from '../../fields.tsx';
import { KindEdit, TagsForm } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { ResourceTable } from '../../ResourceTable.tsx';
import { label, useInVpc, useResources } from '../vpc/ec2.ts';
import { Pick } from '../vpc/parts.tsx';
import {
  attributeValue,
  elb,
  isReachable,
  loadBalancerAttributes,
  loadBalancers,
  targetGroupAttributes,
  targetGroups,
  TargetGroupLink,
  useElbTags,
  useListeners,
  useTargetGroups,
} from './elb.tsx';
import {
  conditionFields,
  describeAction,
  describeCondition,
  toCondition,
  type ConditionRow,
} from './rules.ts';

const { command, Form } = elb;
const nothing = 'Nothing has changed.';
const portHint = (port: string) =>
  isReachable(toNumber(port))
    ? `Opens at http://localhost:${port} on this computer.`
    : 'Only ports 8080 to 8089 open on this computer. Others answer inside Docker only.';

interface ActionState {
  type: ElbAction['Type'];
  group: string;
  url: { protocol: '#{protocol}' | 'HTTP' | 'HTTPS'; host: string; port: string; path: string };
  query: string;
  permanent: boolean;
  code: string;
  contentType: 'text/plain' | 'text/html' | 'application/json';
  body: string;
}
/** What happens with a request: the choices of a listener and of a rule. */
function useAction(before?: ElbAction) {
  const redirect = before?.Type === 'redirect' ? before.RedirectConfig : undefined;
  const fixed = before?.Type === 'fixed-response' ? before.FixedResponseConfig : undefined;
  const [state, setState] = useState<ActionState>({
    type: before?.Type ?? 'forward',
    group: before?.Type === 'forward' ? before.TargetGroupArn : '',
    url: {
      protocol: redirect?.Protocol ?? '#{protocol}',
      host: redirect?.Host ?? '#{host}',
      port: redirect?.Port ?? '#{port}',
      path: redirect?.Path ?? '/#{path}',
    },
    query: redirect?.Query ?? '#{query}',
    permanent: redirect?.StatusCode !== 'HTTP_302',
    code: fixed?.StatusCode ?? '503',
    contentType: (fixed?.ContentType as 'text/plain' | undefined) ?? 'text/plain',
    body: fixed?.MessageBody ?? '',
  });
  const set = (change: Partial<ActionState>) => setState((old) => ({ ...old, ...change }));
  const groups = useTargetGroups();
  const { type, url } = state;
  const action: ElbAction =
    type === 'forward'
      ? { Type: type, TargetGroupArn: state.group }
      : type === 'redirect'
        ? {
            Type: type,
            RedirectConfig: {
              Protocol: url.protocol,
              Host: url.host,
              Port: url.port,
              Path: url.path,
              Query: state.query,
              StatusCode: state.permanent ? 'HTTP_301' : 'HTTP_302',
            },
          }
        : {
            Type: type,
            FixedResponseConfig: {
              StatusCode: state.code,
              ContentType: state.contentType,
              MessageBody: state.body,
            },
          };
  const fields = (
    <Stack>
      <FormField label="Routing action">
        <RadioGroup
          value={type}
          onChange={({ detail }) => set({ type: detail.value as ElbAction['Type'] })}
          items={[
            { value: 'forward', label: 'Forward to target group' },
            { value: 'redirect', label: 'Redirect to URL' },
            { value: 'fixed-response', label: 'Return fixed response' },
          ]}
        />
      </FormField>
      {type === 'forward' && (
        <SpaceBetween size="xs">
          <SelectField
            title="Target group"
            query={groups}
            options={(groups.data ?? []).map((group) => ({
              value: group.TargetGroupArn,
              label: group.TargetGroupName,
              description: `${group.Protocol}: ${group.Port}`,
            }))}
            empty="No target groups"
            placeholder="Choose a target group"
            value={state.group}
            onChange={(group) => set({ group })}
          />
          <LinkButton href="/elb/create-target-group">Create target group</LinkButton>
        </SpaceBetween>
      )}
      {type === 'redirect' && (
        <>
          <SelectField
            title="Protocol"
            options={[
              { value: '#{protocol}', label: 'The same as the request' },
              { value: 'HTTP' },
              { value: 'HTTPS' },
            ]}
            value={url.protocol}
            onChange={(protocol) => set({ url: { ...url, protocol } })}
          />
          <TextField
            title="Host"
            value={url.host}
            onChange={(host) => set({ url: { ...url, host } })}
            constraint="#{host} keeps the host of the request. The fields below work the same way."
          />
          <TextField
            title="Port"
            value={url.port}
            onChange={(port) => set({ url: { ...url, port } })}
          />
          <TextField
            title="Path"
            value={url.path}
            onChange={(path) => set({ url: { ...url, path } })}
          />
          <TextField title="Query" value={state.query} onChange={(query) => set({ query })} />
          <FormField label="Status code">
            <RadioGroup
              value={state.permanent ? '301' : '302'}
              onChange={({ detail }) => set({ permanent: detail.value === '301' })}
              items={[
                { value: '301', label: '301 - Permanently moved' },
                { value: '302', label: '302 - Found' },
              ]}
            />
          </FormField>
        </>
      )}
      {type === 'fixed-response' && (
        <>
          <TextField
            title="Response code"
            number
            value={state.code}
            onChange={(code) => set({ code })}
            constraint="2XX, 4XX or 5XX."
          />
          <SelectField
            title="Content type"
            options={[
              { value: 'text/plain' },
              { value: 'text/html' },
              { value: 'application/json' },
            ]}
            value={state.contentType}
            onChange={(contentType) => set({ contentType })}
          />
          <FormField label="Response body - optional">
            <Textarea
              value={state.body}
              onChange={({ detail }) => set({ body: detail.value })}
              rows={4}
            />
          </FormField>
        </>
      )}
    </Stack>
  );
  return { action, fields };
}

const Problem = ({ children }: { children: string | undefined }) =>
  children ? <FormField errorText={children} /> : null;

export function CreateLoadBalancer() {
  const [name, setName] = useState('');
  const [scheme, setScheme] = useState<'internet-facing' | 'internal'>('internet-facing');
  const vpcs = useResources('vpc');
  const [chosenVpc, setVpc] = useState('');
  const vpcId = chosenVpc || (vpcs.data?.find(({ IsDefault }) => IsDefault)?.Id ?? '');
  const [subnets, setSubnets] = useState<string[]>([]);
  const allSubnets = useInVpc('subnet', vpcId);
  const groups = useInVpc('securityGroup', vpcId);
  const [chosenGroups, setGroups] = useState<string[]>();
  // AWS starts with the default group of the VPC.
  const own =
    chosenGroups ??
    (groups.data ?? []).filter(({ GroupName }) => GroupName === 'default').map(({ Id }) => Id);
  const [port, setPort] = useState('80');
  const { action, fields } = useAction();
  const { tags, field: tagsField } = useTags();
  return (
    <CreateWithListener
      listener={{ Protocol: 'HTTP', Port: toNumber(port), DefaultActions: [action] }}
      balancer={{
        Name: name,
        Type: 'application',
        Scheme: scheme,
        Subnets: subnets,
        SecurityGroups: own,
        ...(tags.length && { Tags: tags }),
      }}
    >
      {(error, field) => (
        <Stack>
          <Header variant="h2">Basic configuration</Header>
          <TextField
            title="Load balancer name"
            value={name}
            onChange={setName}
            constraint="Up to 32 letters, numbers and hyphens. It cannot be changed later."
            error={field === 'Name' ? error : undefined}
          />
          <FormField label="Scheme" description="It cannot be changed later.">
            <RadioGroup
              value={scheme}
              onChange={({ detail }) => setScheme(detail.value as 'internal')}
              items={[
                {
                  value: 'internet-facing',
                  label: 'Internet-facing',
                  description: 'Serves requests from the internet.',
                },
                {
                  value: 'internal',
                  label: 'Internal',
                  description: 'Serves requests from inside the VPC.',
                },
              ]}
            />
          </FormField>
          <Header variant="h2">Network mapping</Header>
          <Pick
            kind="vpc"
            title="VPC"
            value={vpcId}
            onChange={(id) => {
              setVpc(id);
              setSubnets([]);
              setGroups(undefined);
            }}
          />
          <MultiField
            title="Availability Zones and subnets"
            description="Choose subnets in at least two zones, one in each."
            query={allSubnets}
            options={(allSubnets.data ?? []).map((subnet) => ({
              value: subnet.Id,
              label: label(subnet),
              description: `${subnet.AvailabilityZone}, ${subnet.CidrBlock}`,
            }))}
            value={subnets}
            onChange={setSubnets}
            placeholder="Choose subnets"
            error={field === 'Subnets' ? error : undefined}
          />
          <MultiField
            title="Security groups"
            query={groups}
            options={(groups.data ?? []).map((group) => ({ value: group.Id, label: label(group) }))}
            value={own}
            onChange={setGroups}
            placeholder="Choose security groups"
            error={field === 'SecurityGroups' ? error : undefined}
          />
          <Header variant="h2">Listeners and routing</Header>
          <TextField
            title="HTTP port"
            number
            value={port}
            onChange={setPort}
            constraint={portHint(port)}
            error={field === 'Port' ? error : undefined}
          />
          {fields}
          <Problem>{field === 'DefaultActions' ? error : undefined}</Problem>
          {tagsField(field === 'Tags' ? error : undefined)}
        </Stack>
      )}
    </CreateWithListener>
  );
}

interface CreateProps {
  balancer: ElbInput<'CreateLoadBalancer'>;
  listener: Omit<ElbInput<'CreateListener'>, 'LoadBalancerArn'>;
  children: (error: string | undefined, field: string | undefined) => React.ReactNode;
}
/** The listener needs the ARN of the load balancer, so it is created from the first answer. */
function CreateWithListener({ balancer, listener, children }: CreateProps) {
  return (
    <Form
      title="Create Application Load Balancer"
      description="Spreads HTTP requests across targets in several Availability Zones."
      submitText="Create load balancer"
      commands={[
        command('CreateLoadBalancer', balancer),
        command('CreateListener', { LoadBalancerArn: '<load-balancer-arn>', ...listener }),
      ]}
      fill={(input, [answer]) =>
        'LoadBalancerArn' in input && answer
          ? {
              ...input,
              LoadBalancerArn: (answer as ElbOutputs['CreateLoadBalancer']).LoadBalancers[0]!
                .LoadBalancerArn,
            }
          : input
      }
      success={`Successfully created load balancer ${balancer.Name}.`}
      returnTo="/elb/load-balancers"
      resultPath={() => `/elb/load-balancers/${balancer.Name}`}
    >
      {children}
    </Form>
  );
}

export const EditSecurityGroups = () => (
  <KindEdit kind={loadBalancers}>
    {(item, returnTo) => (
      <GroupsForm
        arn={item.LoadBalancerArn}
        name={item.LoadBalancerName}
        vpcId={item.VpcId ?? ''}
        before={item.SecurityGroups ?? []}
        returnTo={returnTo}
      />
    )}
  </KindEdit>
);
interface GroupsFormProps {
  arn: string;
  name: string;
  vpcId: string;
  before: string[];
  returnTo: string;
}
function GroupsForm({ arn, name, vpcId, before, returnTo }: GroupsFormProps) {
  const [groups, setGroups] = useState(before);
  const all = useInVpc('securityGroup', vpcId);
  return (
    <Form
      title="Edit security groups"
      description={`For load balancer ${name}`}
      commands={
        groups.join() === before.join()
          ? nothing
          : [command('SetSecurityGroups', { LoadBalancerArn: arn, SecurityGroups: groups })]
      }
      success="Successfully edited the security groups."
      returnTo={`${returnTo}?tab=security`}
    >
      {(error) => (
        <MultiField
          title="Security groups"
          query={all}
          options={(all.data ?? []).map((group) => ({ value: group.Id, label: label(group) }))}
          value={groups}
          onChange={setGroups}
          error={error}
        />
      )}
    </Form>
  );
}

export const EditLoadBalancerAttributes = () => (
  <KindEdit kind={loadBalancers}>
    {({ LoadBalancerArn, LoadBalancerName }, returnTo) => (
      <BalancerAttributes arn={LoadBalancerArn} name={LoadBalancerName} returnTo={returnTo} />
    )}
  </KindEdit>
);
interface AttributesProps {
  arn: string;
  name: string;
  returnTo: string;
}
function BalancerAttributes(props: AttributesProps) {
  const query = elb.useCall('DescribeLoadBalancerAttributes', { LoadBalancerArn: props.arn });
  return (
    <Load query={query} what="attributes" fresh>
      {({ Attributes }) => (
        <BalancerAttributesForm
          {...props}
          protectedBefore={attributeValue(Attributes, loadBalancerAttributes.protection) === 'true'}
          idleBefore={attributeValue(Attributes, loadBalancerAttributes.idle)}
        />
      )}
    </Load>
  );
}
function BalancerAttributesForm({
  arn,
  name,
  returnTo,
  protectedBefore,
  idleBefore,
}: AttributesProps & { protectedBefore: boolean; idleBefore: string }) {
  const [isProtected, setProtected] = useState(protectedBefore);
  const [idle, setIdle] = useState(idleBefore);
  const seconds = toNumber(idle);
  return (
    <Form
      title="Edit load balancer attributes"
      description={`For ${name}`}
      commands={
        isProtected === protectedBefore && idle === idleBefore
          ? nothing
          : !Number.isInteger(seconds) || seconds < 1 || seconds > 4000
            ? 'The idle timeout must be between 1 and 4,000 seconds.'
            : [
                command('ModifyLoadBalancerAttributes', {
                  LoadBalancerArn: arn,
                  Attributes: [
                    { Key: loadBalancerAttributes.protection, Value: String(isProtected) },
                    { Key: loadBalancerAttributes.idle, Value: idle },
                  ],
                }),
              ]
      }
      success="Successfully edited the attributes."
      returnTo={`${returnTo}?tab=attributes`}
    >
      {(error) => (
        <Stack>
          <TextField
            title="Connection idle timeout (seconds)"
            number
            value={idle}
            onChange={setIdle}
            constraint="From 1 to 4,000."
            error={error}
          />
          <Check
            checked={isProtected}
            onChange={setProtected}
            description="The load balancer cannot be deleted until this is turned off."
          >
            Deletion protection
          </Check>
        </Stack>
      )}
    </Form>
  );
}

interface ListenerProps {
  arn: string;
  name: string;
  returnTo: string;
}
export const AddListener = () => (
  <KindEdit kind={loadBalancers}>
    {({ LoadBalancerArn, LoadBalancerName }, returnTo) => (
      <ListenerForm arn={LoadBalancerArn} name={LoadBalancerName} returnTo={returnTo} />
    )}
  </KindEdit>
);
function ListenerForm({ arn, name, returnTo }: ListenerProps) {
  const [port, setPort] = useState('80');
  const { action, fields } = useAction();
  return (
    <Form
      title="Add listener"
      description={`For load balancer ${name}`}
      submitText="Add listener"
      commands={[
        command('CreateListener', {
          LoadBalancerArn: arn,
          Protocol: 'HTTP',
          Port: toNumber(port),
          DefaultActions: [action],
        }),
      ]}
      success={`Successfully added the listener HTTP:${port}.`}
      returnTo={returnTo}
    >
      {(error, field) => (
        <Stack>
          <TextField
            title="HTTP port"
            number
            value={port}
            onChange={setPort}
            constraint={portHint(port)}
            error={field === 'Port' ? error : undefined}
          />
          {fields}
          <Problem>{field === 'DefaultActions' ? error : undefined}</Problem>
        </Stack>
      )}
    </Form>
  );
}

/** Finds the listener that the address names by its port. */
function WithListener({
  children,
}: {
  children: (
    listener: NonNullable<ElbOutputs['DescribeListeners']['Listeners']>[number],
    path: string,
  ) => React.ReactNode;
}) {
  return (
    <KindEdit kind={loadBalancers}>
      {({ LoadBalancerArn }, path) => (
        <FindListener arn={LoadBalancerArn} path={path}>
          {children}
        </FindListener>
      )}
    </KindEdit>
  );
}
function FindListener({
  arn,
  path,
  children,
}: {
  arn: string;
  path: string;
  children: React.ComponentProps<typeof WithListener>['children'];
}) {
  const { port } = useParams();
  return (
    <Load query={useListeners(arn)} what="listener" fresh>
      {(listeners) => {
        const listener = listeners.find(({ Port }) => String(Port) === port);
        return listener ? children(listener, path) : `There is no listener on port ${port}.`;
      }}
    </Load>
  );
}

export const ListenerDetail = () => (
  <WithListener>
    {(listener, path) => <ListenerPage listener={listener} path={path} />}
  </WithListener>
);
type Listener = NonNullable<ElbOutputs['DescribeListeners']['Listeners']>[number];
function ListenerPage({ listener, path }: { listener: Listener; path: string }) {
  const { ListenerArn, Port, Protocol } = listener;
  const navigate = useNavigate();
  const rules = elb.useAll('DescribeRules', { ListenerArn }, (page) => page.Rules);
  const here = `${path}/listeners/${Port}`;
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <elb.Confirm
                button="Delete listener"
                title="Delete listener?"
                commands={[command('DeleteListener', { ListenerArn })]}
                success="Successfully deleted the listener."
                onDone={() => navigate(path)}
              >
                The load balancer stops answering on port <b>{Port}</b>. The rules of the listener
                are deleted too.
              </elb.Confirm>
              <LinkButton href={`${here}/edit`}>Edit listener</LinkButton>
            </SpaceBetween>
          }
        >{`${Protocol}:${Port}`}</Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Details</Header>}>
          <KeyValuePairs
            columns={3}
            items={[
              { label: 'Protocol:Port', value: `${Protocol}:${Port}` },
              { label: 'Default action', value: listener.DefaultActions.map(describeAction) },
              {
                label: 'Target group',
                value: listener.DefaultActions.map((action) =>
                  action.Type === 'forward' ? (
                    <TargetGroupLink key={action.TargetGroupArn} arn={action.TargetGroupArn} />
                  ) : (
                    '-'
                  ),
                ),
              },
            ]}
          />
        </Container>
        <ResourceTable
          id="elb.rules"
          title="Listener rules"
          description="Rules are checked from the lowest priority number. The default comes last."
          singular="rule"
          plural="rules"
          query={rules}
          selection="single"
          keyOf={({ RuleArn }) => RuleArn}
          nameOf={({ Priority }) => Priority}
          actions={([rule]) => (
            <>
              <elb.Confirm
                button="Delete rule"
                disabled={!rule || rule.IsDefault}
                disabledReason={
                  rule?.IsDefault ? 'The default rule is deleted with its listener.' : undefined
                }
                title="Delete rule?"
                commands={rule ? [command('DeleteRule', { RuleArn: rule.RuleArn })] : []}
                success="Successfully deleted the rule."
              >
                Requests that matched priority <b>{rule?.Priority}</b> go to the next rule that
                fits.
              </elb.Confirm>
              <LinkButton href={`${here}/add-rule`}>Add rule</LinkButton>
            </>
          )}
          columns={[
            { id: 'priority', header: 'Priority', cell: ({ Priority }) => Priority },
            {
              id: 'conditions',
              header: 'Conditions (If)',
              cell: ({ Conditions = [], IsDefault }) =>
                IsDefault
                  ? 'If no other rule applies'
                  : Conditions.map(describeCondition).join(' and '),
            },
            {
              id: 'actions',
              header: 'Actions (Then)',
              cell: ({ Actions }) => Actions.map(describeAction).join(', '),
            },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

export const EditListener = () => (
  <WithListener>
    {(listener, path) => <EditListenerForm listener={listener} path={path} />}
  </WithListener>
);
function EditListenerForm({ listener, path }: { listener: Listener; path: string }) {
  const [port, setPort] = useState(String(listener.Port));
  const { action, fields } = useAction(listener.DefaultActions[0]);
  return (
    <Form
      title="Edit listener"
      description={`${listener.Protocol}:${listener.Port}`}
      commands={[
        command('ModifyListener', {
          ListenerArn: listener.ListenerArn,
          Port: toNumber(port),
          DefaultActions: [action],
        }),
      ]}
      success="Successfully edited the listener."
      returnTo={path}
    >
      {(error, field) => (
        <Stack>
          <TextField
            title="HTTP port"
            number
            value={port}
            onChange={setPort}
            constraint={portHint(port)}
            error={field === 'Port' ? error : undefined}
          />
          {fields}
          <Problem>{field === 'DefaultActions' ? error : undefined}</Problem>
        </Stack>
      )}
    </Form>
  );
}

export const AddRule = () => (
  <WithListener>
    {({ ListenerArn, Port }, path) => (
      <RuleForm arn={ListenerArn} returnTo={`${path}/listeners/${Port}`} />
    )}
  </WithListener>
);
function RuleForm({ arn, returnTo }: { arn: string; returnTo: string }) {
  const first: ConditionRow = { field: 'path-pattern', key: '', values: '' };
  const [rows, setRows] = useState([first]);
  const [priority, setPriority] = useState('');
  const { action, fields } = useAction();
  const edit = (index: number, change: Partial<ConditionRow>) =>
    setRows(rows.map((row, other) => (other === index ? { ...row, ...change } : row)));
  const empty = rows.some(({ values }) => !values.trim());
  return (
    <Form
      title="Add rule"
      submitText="Add rule"
      commands={
        empty
          ? 'Every condition needs a value.'
          : [
              command('CreateRule', {
                ListenerArn: arn,
                Priority: toNumber(priority),
                Conditions: rows.map(toCondition),
                Actions: [action],
              }),
            ]
      }
      success="Successfully added the rule."
      returnTo={returnTo}
    >
      {(error, field) => (
        <Stack>
          <FormField
            label="Conditions"
            description="A request must match all of them. Separate several values with commas: one match is enough."
            errorText={empty || field === 'Conditions' ? error : undefined}
            stretch
          >
            <AttributeEditor
              items={rows}
              addButtonText="Add condition"
              removeButtonText="Remove"
              empty="No conditions."
              disableAddButton={rows.length >= 5}
              onAddButtonClick={() => setRows([...rows, first])}
              onRemoveButtonClick={({ detail }) =>
                setRows(rows.filter((_, index) => index !== detail.itemIndex))
              }
              definition={[
                {
                  label: 'Rule condition type',
                  control: (row: ConditionRow, index) => (
                    <Select
                      ariaLabel={`Type of condition ${index + 1}`}
                      options={conditionFields.map(({ value, label: text }) => ({
                        value,
                        label: text,
                      }))}
                      selectedOption={{
                        value: row.field,
                        label: conditionFields.find(({ value }) => value === row.field)!.label,
                      }}
                      onChange={({ detail }) =>
                        edit(index, {
                          field: detail.selectedOption.value as ConditionRow['field'],
                          key: '',
                        })
                      }
                    />
                  ),
                },
                {
                  label: 'Header or key',
                  control: (row: ConditionRow, index) => (
                    <Input
                      ariaLabel={`Header or key of condition ${index + 1}`}
                      value={row.key}
                      disabled={!/header$|query/.test(row.field) || row.field === 'host-header'}
                      onChange={({ detail }) => edit(index, { key: detail.value.trim() })}
                    />
                  ),
                },
                {
                  label: 'Value',
                  control: (row: ConditionRow, index) => (
                    <Input
                      ariaLabel={`Value of condition ${index + 1}`}
                      value={row.values}
                      placeholder={conditionFields.find(({ value }) => value === row.field)!.hint}
                      onChange={({ detail }) => edit(index, { values: detail.value })}
                    />
                  ),
                },
              ]}
            />
          </FormField>
          {fields}
          <Problem>{field === 'Actions' ? error : undefined}</Problem>
          <TextField
            title="Priority"
            number
            value={priority}
            onChange={setPriority}
            constraint="From 1 to 50,000. Lower numbers are checked first."
            error={field === 'Priority' ? error : undefined}
          />
        </Stack>
      )}
    </Form>
  );
}

/** Starts with the defaults that AWS documents for instances. */
function useHealthCheck(before?: TargetGroup) {
  const [state, setState] = useState({
    protocol: before?.HealthCheckProtocol ?? ('HTTP' as const),
    path: before?.HealthCheckPath ?? '/',
    port: before?.HealthCheckPort ?? 'traffic-port',
    healthy: String(before?.HealthyThresholdCount ?? 5),
    unhealthy: String(before?.UnhealthyThresholdCount ?? 2),
    timeout: String(before?.HealthCheckTimeoutSeconds ?? 5),
    interval: String(before?.HealthCheckIntervalSeconds ?? 30),
    codes: before?.Matcher?.HttpCode ?? '200',
  });
  const text = (
    title: string,
    key: Exclude<keyof typeof state, 'protocol'>,
    name: string,
    constraint?: string,
  ) => ({ title, key, name, constraint });
  return {
    input: {
      HealthCheckProtocol: state.protocol,
      HealthCheckPath: state.path,
      HealthCheckPort: state.port,
      HealthyThresholdCount: toNumber(state.healthy),
      UnhealthyThresholdCount: toNumber(state.unhealthy),
      HealthCheckTimeoutSeconds: toNumber(state.timeout),
      HealthCheckIntervalSeconds: toNumber(state.interval),
      Matcher: { HttpCode: state.codes },
    },
    fields: (error: string | undefined, field: string | undefined) => (
      <>
        <SelectField
          title="Health check protocol"
          options={[{ value: 'HTTP' }, { value: 'HTTPS' }]}
          value={state.protocol}
          onChange={(protocol) => setState({ ...state, protocol })}
        />
        {[
          text('Health check path', 'path', 'HealthCheckPath'),
          text(
            'Health check port',
            'port',
            'HealthCheckPort',
            'traffic-port is the port of the target.',
          ),
          text(
            'Healthy threshold',
            'healthy',
            'HealthyThresholdCount',
            'Successes in a row, 2 to 10.',
          ),
          text(
            'Unhealthy threshold',
            'unhealthy',
            'UnhealthyThresholdCount',
            'Failures in a row, 2 to 10.',
          ),
          text('Timeout (seconds)', 'timeout', 'HealthCheckTimeoutSeconds', '2 to 120 seconds.'),
          text('Interval (seconds)', 'interval', 'HealthCheckIntervalSeconds', '5 to 300 seconds.'),
          text('Success codes', 'codes', 'Matcher', 'Such as 200,202 or 200-299.'),
        ].map(({ title, key, name, constraint }) => (
          <TextField
            key={key}
            title={title}
            value={state[key]}
            onChange={(value) => setState({ ...state, [key]: value })}
            constraint={constraint}
            error={field === name ? error : undefined}
          />
        ))}
      </>
    ),
  };
}

export function CreateTargetGroup() {
  const [name, setName] = useState('');
  const [protocol, setProtocol] = useState<'HTTP' | 'HTTPS'>('HTTP');
  const [port, setPort] = useState('80');
  const vpcs = useResources('vpc');
  const [chosenVpc, setVpc] = useState('');
  const vpcId = chosenVpc || (vpcs.data?.find(({ IsDefault }) => IsDefault)?.Id ?? '');
  const check = useHealthCheck();
  const { tags, field: tagsField } = useTags();
  return (
    <Form
      title="Create target group"
      description="For instances. Register them after creating the group, or let an Auto Scaling group do it."
      submitText="Create target group"
      commands={[
        command('CreateTargetGroup', {
          Name: name,
          TargetType: 'instance',
          Protocol: protocol,
          Port: toNumber(port),
          VpcId: vpcId,
          ...check.input,
          ...(tags.length && { Tags: tags }),
        }),
      ]}
      success={`Successfully created target group ${name}.`}
      returnTo="/elb/target-groups"
      resultPath={() => `/elb/target-groups/${name}`}
    >
      {(error, field) => (
        <Stack>
          <TextField
            title="Target group name"
            value={name}
            onChange={setName}
            constraint="Up to 32 letters, numbers and hyphens."
            error={field === 'Name' ? error : undefined}
          />
          <SelectField
            title="Protocol"
            options={[{ value: 'HTTP' }, { value: 'HTTPS' }]}
            value={protocol}
            onChange={setProtocol}
          />
          <TextField
            title="Port"
            number
            value={port}
            onChange={setPort}
            error={field === 'Port' ? error : undefined}
          />
          <Pick
            kind="vpc"
            title="VPC"
            value={vpcId}
            onChange={setVpc}
            error={field === 'VpcId' ? error : undefined}
          />
          <Header variant="h2">Health checks</Header>
          {check.fields(error, field)}
          {tagsField(field === 'Tags' ? error : undefined)}
        </Stack>
      )}
    </Form>
  );
}

export const EditHealthCheck = () => (
  <KindEdit kind={targetGroups}>
    {(item, returnTo) => <HealthCheckForm item={item} returnTo={returnTo} />}
  </KindEdit>
);
function HealthCheckForm({ item, returnTo }: { item: TargetGroup; returnTo: string }) {
  const check = useHealthCheck(item);
  return (
    <Form
      title="Edit health check settings"
      description={`For target group ${item.TargetGroupName}`}
      commands={[
        command('ModifyTargetGroup', { TargetGroupArn: item.TargetGroupArn, ...check.input }),
      ]}
      success="Successfully edited the health check settings."
      returnTo={`${returnTo}?tab=health`}
    >
      {(error, field) => <Stack>{check.fields(error, field)}</Stack>}
    </Form>
  );
}

export const EditTargetGroupAttributes = () => (
  <KindEdit kind={targetGroups}>
    {({ TargetGroupArn, TargetGroupName }, returnTo) => (
      <GroupAttributes arn={TargetGroupArn} name={TargetGroupName} returnTo={returnTo} />
    )}
  </KindEdit>
);
function GroupAttributes(props: AttributesProps) {
  const query = elb.useCall('DescribeTargetGroupAttributes', { TargetGroupArn: props.arn });
  return (
    <Load query={query} what="attributes" fresh>
      {({ Attributes }) => (
        <GroupAttributesForm
          {...props}
          before={{
            delay: attributeValue(Attributes, targetGroupAttributes.delay),
            sticky: attributeValue(Attributes, targetGroupAttributes.sticky) === 'true',
            duration: attributeValue(Attributes, targetGroupAttributes.duration) || '86400',
          }}
        />
      )}
    </Load>
  );
}
interface Attributes {
  delay: string;
  sticky: boolean;
  duration: string;
}
function GroupAttributesForm({
  arn,
  name,
  returnTo,
  before,
}: AttributesProps & { before: Attributes }) {
  const [state, setState] = useState(before);
  const delay = toNumber(state.delay);
  const duration = toNumber(state.duration);
  const problem =
    JSON.stringify(state) === JSON.stringify(before)
      ? nothing
      : !Number.isInteger(delay) || delay < 0 || delay > 3600
        ? 'The deregistration delay must be between 0 and 3,600 seconds.'
        : !Number.isInteger(duration) || duration < 1 || duration > 604_800
          ? 'The stickiness duration must be between 1 and 604,800 seconds.'
          : undefined;
  return (
    <Form
      title="Edit target group attributes"
      description={`For ${name}`}
      commands={
        problem ?? [
          command('ModifyTargetGroupAttributes', {
            TargetGroupArn: arn,
            Attributes: [
              { Key: targetGroupAttributes.delay, Value: state.delay },
              { Key: targetGroupAttributes.sticky, Value: String(state.sticky) },
              { Key: targetGroupAttributes.duration, Value: state.duration },
            ],
          }),
        ]
      }
      success="Successfully edited the attributes."
      returnTo={`${returnTo}?tab=attributes`}
    >
      {(error) => (
        <Stack>
          <TextField
            title="Deregistration delay (seconds)"
            number
            value={state.delay}
            onChange={(next) => setState({ ...state, delay: next })}
            constraint="How long open requests may finish, from 0 to 3,600."
            error={error}
          />
          <Check
            checked={state.sticky}
            onChange={(sticky) => setState({ ...state, sticky })}
            description="Sends all requests of a visitor to the same target, using a cookie."
          >
            Turn on stickiness
          </Check>
          {state.sticky && (
            <TextField
              title="Stickiness duration (seconds)"
              number
              value={state.duration}
              onChange={(next) => setState({ ...state, duration: next })}
            />
          )}
        </Stack>
      )}
    </Form>
  );
}

export const RegisterTargets = () => (
  <KindEdit kind={targetGroups}>
    {(item, returnTo) => <TargetsForm item={item} returnTo={returnTo} />}
  </KindEdit>
);
function TargetsForm({ item, returnTo }: { item: TargetGroup; returnTo: string }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [port, setPort] = useState(String(item.Port ?? 80));
  const instances = useInVpc('instance', item.VpcId ?? '');
  const running = (instances.data ?? []).filter(({ State }) => State.Name === 'running');
  return (
    <Form
      title="Register targets"
      description={`For target group ${item.TargetGroupName}`}
      submitText="Register targets"
      commands={[
        command('RegisterTargets', {
          TargetGroupArn: item.TargetGroupArn,
          Targets: chosen.map((Id) => ({ Id, Port: toNumber(port) })),
        }),
      ]}
      success="Successfully registered the targets."
      returnTo={returnTo}
    >
      {(error) => (
        <Stack>
          <MultiField
            title="Instances"
            description="Running instances in the VPC of the target group."
            query={instances}
            options={running.map((instance) => ({
              value: instance.Id,
              label: label(instance),
              ...(instance.Placement?.AvailabilityZone && {
                description: instance.Placement.AvailabilityZone,
              }),
            }))}
            value={chosen}
            onChange={setChosen}
            placeholder="Choose instances"
            empty="No running instances"
            error={error}
          />
          <TextField title="Port for the instances" number value={port} onChange={setPort} />
          {running.length === 0 && !instances.isPending && (
            <Button formAction="none" iconName="refresh" onClick={() => void instances.refetch()}>
              Look for instances again
            </Button>
          )}
        </Stack>
      )}
    </Form>
  );
}

interface TagsProps {
  arn: string;
  name: string;
  returnTo: string;
}
function ElbTagsForm({ arn, name, returnTo }: TagsProps) {
  const runner = elb.useRunner();
  const ResourceArns = [arn];
  return (
    <Load query={useElbTags(arn)} what="tags" fresh>
      {({ TagDescriptions }) => (
        <TagsForm
          runner={runner}
          name={name}
          tags={TagDescriptions?.[0]?.Tags ?? []}
          returnTo={returnTo}
          save={(Tags, TagKeys) => [
            ...(TagKeys.length ? [command('RemoveTags', { ResourceArns, TagKeys })] : []),
            ...(Tags.length ? [command('AddTags', { ResourceArns, Tags })] : []),
          ]}
        />
      )}
    </Load>
  );
}
export const LoadBalancerTags = () => (
  <KindEdit kind={loadBalancers}>
    {(item, returnTo) => (
      <ElbTagsForm arn={item.LoadBalancerArn} name={item.LoadBalancerName} returnTo={returnTo} />
    )}
  </KindEdit>
);
export const TargetGroupTags = () => (
  <KindEdit kind={targetGroups}>
    {(item, returnTo) => (
      <ElbTagsForm arn={item.TargetGroupArn} name={item.TargetGroupName} returnTo={returnTo} />
    )}
  </KindEdit>
);
