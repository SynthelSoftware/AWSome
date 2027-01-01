import {
  httpMethods,
  tagList,
  tagRecord,
  type ApigatewayOutputs,
  type Apigatewayv2Outputs,
} from '@awsome/shared';
import FormField from '@cloudscape-design/components/form-field';
import RadioGroup from '@cloudscape-design/components/radio-group';
import { useState, type ReactNode } from 'react';
import { CommandForm, type CommandFormProps } from '../../CommandForm.tsx';
import type { Command } from '../../commands.ts';
import { Check, SelectField, Stack, TextField, toNumber } from '../../fields.tsx';
import { KindEdit, TagsForm } from '../../kind.tsx';
import { useRegion } from '../../preferences.ts';
import { useFunctions } from '../targets.ts';
import {
  apis,
  http,
  onHttp,
  rest,
  targetText,
  useHttpStages,
  useIntegrations,
  useRestResources,
  useRestStages,
  type Api,
} from './apis.tsx';

type Method = (typeof httpMethods)[number];
const nothing = 'Nothing has changed.';
const methodOptions = httpMethods.map((value) => ({ value }));
/** Changes to either kind of API refresh the one list of both. */
const Form = (props: CommandFormProps) => {
  const runner = rest.useRunner();
  return <CommandForm runner={runner} {...props} />;
};
/** The input checks of HTTP APIs, which are another service than the form's own. */
const HttpForm = (props: CommandFormProps) => {
  const runner = { ...http.useRunner(), key: rest.key };
  return <CommandForm runner={runner} {...props} />;
};

interface Target {
  type: 'lambda' | 'http' | 'mock';
  value: string;
}
interface TargetProps {
  target: Target;
  onChange: (target: Target) => void;
  mock?: boolean;
  error: string | undefined;
}
function TargetFields({ target, onChange, mock = false, error }: TargetProps) {
  const functions = useFunctions(target.type === 'lambda');
  return (
    <>
      <SelectField
        title="Integration type"
        options={[
          { value: 'lambda', label: 'Lambda function' },
          { value: 'http', label: mock ? 'HTTP' : 'HTTP URI' },
          ...(mock ? [{ value: 'mock' as const, label: 'Mock' }] : []),
        ]}
        value={target.type}
        onChange={(type: Target['type']) => onChange({ type, value: '' })}
      />
      {target.type === 'lambda' && (
        <SelectField
          title="Lambda function"
          query={functions}
          options={functions.options}
          value={target.value}
          onChange={(value: string) => onChange({ ...target, value })}
          empty="No functions"
          error={error}
        />
      )}
      {target.type === 'http' && (
        <TextField
          title="Endpoint URL"
          value={target.value}
          onChange={(value) => onChange({ ...target, value })}
          placeholder="https://example.com/orders"
          error={error}
        />
      )}
    </>
  );
}
const integrationInput = (ApiId: string, { type, value }: Target) => ({
  ApiId,
  IntegrationUri: value,
  ...(type === 'lambda'
    ? { IntegrationType: 'AWS_PROXY' as const, PayloadFormatVersion: '2.0' as const }
    : {
        IntegrationType: 'HTTP_PROXY' as const,
        IntegrationMethod: 'ANY' as const,
        PayloadFormatVersion: '1.0' as const,
      }),
});
/** Stands for an ID that only an earlier command will give. */
const later = 'to-be-created';

export function CreateApi() {
  const [type, setType] = useState<'HTTP' | 'REST'>('HTTP');
  return type === 'HTTP' ? <CreateHttpApi onType={setType} /> : <CreateRestApi onType={setType} />;
}
interface CreateProps {
  onType: (type: 'HTTP' | 'REST') => void;
}
const TypeField = ({ type, onType }: CreateProps & { type: string }) => (
  <FormField label="Choose an API type">
    <RadioGroup
      value={type}
      onChange={({ detail }) => onType(detail.value as 'HTTP')}
      items={[
        {
          value: 'HTTP',
          label: 'HTTP API',
          description: 'Simple and quick: passes requests to functions or web addresses.',
        },
        {
          value: 'REST',
          label: 'REST API',
          description: 'Full control over resources, methods and answers.',
        },
      ]}
    />
  </FormField>
);

function CreateHttpApi({ onType }: CreateProps) {
  const [name, setName] = useState('');
  const [hasTarget, setHasTarget] = useState(false);
  const [target, setTarget] = useState<Target>({ type: 'lambda', value: '' });
  const [method, setMethod] = useState<Method>('ANY');
  const [path, setPath] = useState('/');
  const [stage, setStage] = useState('$default');
  const [autoDeploy, setAutoDeploy] = useState(true);
  const commands = [
    http.command('CreateApi', { Name: name, ProtocolType: 'HTTP' }),
    ...(hasTarget
      ? [
          http.command('CreateIntegration', integrationInput(later, target)),
          http.command('CreateRoute', {
            ApiId: later,
            RouteKey: `${method} ${path}`,
            Target: `integrations/${later}`,
          }),
        ]
      : []),
    http.command('CreateStage', { ApiId: later, StageName: stage, AutoDeploy: autoDeploy }),
  ];
  return (
    <HttpForm
      title="Create API"
      submitText="Create"
      commands={commands}
      fill={(input, [api, integration]) => ({
        ...input,
        ...(api !== undefined && { ApiId: (api as Apigatewayv2Outputs['CreateApi']).ApiId }),
        ...('Target' in input && {
          Target: `integrations/${(integration as Apigatewayv2Outputs['CreateIntegration']).IntegrationId}`,
        }),
      })}
      success={`Successfully created the API ${name}.`}
      returnTo="/apigateway/apis"
    >
      {(error, field) => (
        <Stack>
          <TypeField type="HTTP" onType={onType} />
          <TextField
            title="API name"
            value={name}
            onChange={setName}
            error={field === 'Name' ? error : undefined}
          />
          <Check checked={hasTarget} onChange={setHasTarget}>
            Add an integration and a route now
          </Check>
          {hasTarget && (
            <>
              <TargetFields
                target={target}
                onChange={setTarget}
                error={field === 'IntegrationUri' ? error : undefined}
              />
              <SelectField
                title="Method"
                options={methodOptions}
                value={method}
                onChange={setMethod}
              />
              <TextField
                title="Resource path"
                value={path}
                onChange={setPath}
                constraint="Such as /orders, /orders/{id} or /{proxy+}."
                error={field === 'RouteKey' ? error : undefined}
              />
            </>
          )}
          <TextField
            title="Stage name"
            value={stage}
            onChange={setStage}
            constraint="The stage $default answers without a name in the address."
            error={field === 'StageName' ? error : undefined}
          />
          <Check checked={autoDeploy} onChange={setAutoDeploy}>
            Auto-deploy
          </Check>
        </Stack>
      )}
    </HttpForm>
  );
}

function CreateRestApi({ onType }: CreateProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [endpoint, setEndpoint] = useState<'REGIONAL' | 'EDGE' | 'PRIVATE'>('REGIONAL');
  return (
    <Form
      title="Create API"
      submitText="Create API"
      commands={[
        rest.command('CreateRestApi', {
          name,
          ...(description && { description }),
          endpointConfiguration: { types: [endpoint] },
        }),
      ]}
      success={`Successfully created the API ${name}.`}
      returnTo="/apigateway/apis"
      resultPath={(api) => `/apigateway/apis/${(api as ApigatewayOutputs['CreateRestApi']).id}`}
    >
      {(error, field) => (
        <Stack>
          <TypeField type="REST" onType={onType} />
          <TextField
            title="API name"
            value={name}
            onChange={setName}
            error={field === 'name' ? error : undefined}
          />
          <TextField
            title="Description - optional"
            value={description}
            onChange={setDescription}
            error={field === 'description' ? error : undefined}
          />
          <SelectField
            title="API endpoint type"
            options={[
              { value: 'REGIONAL', label: 'Regional' },
              { value: 'EDGE', label: 'Edge-optimized' },
              { value: 'PRIVATE', label: 'Private' },
            ]}
            value={endpoint}
            onChange={setEndpoint}
          />
        </Stack>
      )}
    </Form>
  );
}

interface FormProps {
  api: Api;
  returnTo: string;
}
const forApi = (Page: (props: FormProps) => ReactNode) =>
  function ApiPage() {
    return (
      <KindEdit kind={apis}>{(api, returnTo) => <Page api={api} returnTo={returnTo} />}</KindEdit>
    );
  };

export const EditApi = forApi(function EditApiForm({ api, returnTo }) {
  const [name, setName] = useState(api.name);
  const [description, setDescription] = useState(api.description);
  const restChanges = [
    ...(name !== api.name ? [{ op: 'replace' as const, path: '/name' as const, value: name }] : []),
    ...(description !== api.description
      ? [{ op: 'replace' as const, path: '/description' as const, value: description }]
      : []),
  ];
  const isRest = api.type === 'REST';
  const command: Command = isRest
    ? rest.command('UpdateRestApi', { restApiId: api.id, patchOperations: restChanges })
    : http.command('UpdateApi', { ApiId: api.id, Name: name, Description: description });
  const Wrapper = isRest ? Form : HttpForm;
  return (
    <Wrapper
      title="Edit API"
      description={api.id}
      commands={!name ? 'Enter a name for the API.' : restChanges.length ? [command] : nothing}
      success="Successfully edited the API."
      returnTo={returnTo}
    >
      {(error) => (
        <Stack>
          <TextField title="API name" value={name} onChange={setName} error={error} />
          <TextField title="Description - optional" value={description} onChange={setDescription} />
        </Stack>
      )}
    </Wrapper>
  );
});

export const ApiTags = forApi(function ApiTagsForm({ api, returnTo }) {
  const runner = rest.useRunner();
  const arn = `arn:aws:apigateway:${runner.region}::/${api.type === 'REST' ? 'restapis' : 'apis'}/${api.id}`;
  return (
    <TagsForm
      runner={runner}
      name={api.name}
      tags={tagList(api.tags)}
      returnTo={returnTo}
      save={(changed, removed) =>
        api.type === 'REST'
          ? [
              ...(removed.length
                ? [rest.command('UntagResource', { resourceArn: arn, tagKeys: removed })]
                : []),
              ...(changed.length
                ? [rest.command('TagResource', { resourceArn: arn, tags: tagRecord(changed) })]
                : []),
            ]
          : [
              ...(removed.length
                ? [onHttp(http.command('UntagResource', { ResourceArn: arn, TagKeys: removed }))]
                : []),
              ...(changed.length
                ? [
                    onHttp(
                      http.command('TagResource', { ResourceArn: arn, Tags: tagRecord(changed) }),
                    ),
                  ]
                : []),
            ]
      }
    />
  );
});

export const CreateResource = forApi(function CreateResourceForm({ api, returnTo }) {
  const resources = useRestResources(api);
  const [chosen, setParent] = useState<string>();
  const parentId = chosen ?? resources.data?.find(({ path }) => path === '/')?.id ?? '';
  const [name, setName] = useState('');
  return (
    <Form
      title="Create resource"
      submitText="Create resource"
      commands={[rest.command('CreateResource', { restApiId: api.id, parentId, pathPart: name })]}
      success="Successfully created the resource."
      returnTo={returnTo}
    >
      {(error, field) => (
        <Stack>
          <SelectField
            title="Resource path"
            query={resources}
            options={(resources.data ?? []).map(({ id, path }) => ({ value: id, label: path }))}
            value={parentId}
            onChange={setParent}
          />
          <TextField
            title="Resource name"
            value={name}
            onChange={setName}
            constraint="Such as orders, {id} or {proxy+} for everything below."
            error={field === 'pathPart' ? error : undefined}
          />
        </Stack>
      )}
    </Form>
  );
});

export const CreateMethod = forApi(function CreateMethodForm({ api, returnTo }) {
  const [region] = useRegion();
  const resources = useRestResources(api);
  const [chosen, setResource] = useState<string>();
  const resourceId = chosen ?? resources.data?.find(({ path }) => path === '/')?.id ?? '';
  const [method, setMethod] = useState<Method>('GET');
  const [target, setTarget] = useState<Target>({ type: 'lambda', value: '' });
  const [authorization, setAuthorization] = useState<'NONE' | 'AWS_IAM'>('NONE');
  const where = { restApiId: api.id, resourceId, httpMethod: method };
  const exists =
    resources.data?.find(({ id }) => id === resourceId)?.resourceMethods?.[method] !== undefined;
  const integration = {
    lambda: {
      type: 'AWS_PROXY' as const,
      // Lambda is always called with POST, whatever the request was.
      integrationHttpMethod: 'POST' as const,
      uri: `arn:aws:apigateway:${region}:lambda:path/2015-03-31/functions/${target.value}/invocations`,
    },
    http: { type: 'HTTP_PROXY' as const, integrationHttpMethod: method, uri: target.value },
    mock: {
      type: 'MOCK' as const,
      requestTemplates: { 'application/json': '{"statusCode": 200}' },
    },
  }[target.type];
  return (
    <Form
      title="Create method"
      submitText="Create method"
      commands={
        exists
          ? 'The resource already has this method.'
          : [
              rest.command('PutMethod', {
                ...where,
                authorizationType: authorization,
                apiKeyRequired: false,
              }),
              rest.command('PutIntegration', { ...where, ...integration }),
              ...(target.type === 'mock'
                ? [
                    rest.command('PutMethodResponse', { ...where, statusCode: '200' }),
                    rest.command('PutIntegrationResponse', {
                      ...where,
                      statusCode: '200',
                      responseTemplates: { 'application/json': '{"message": "Mock answer"}' },
                    }),
                  ]
                : []),
            ]
      }
      success="Successfully created the method. Deploy the API to use it."
      returnTo={returnTo}
    >
      {(error, field) => (
        <Stack>
          <SelectField
            title="Resource"
            query={resources}
            options={(resources.data ?? []).map(({ id, path }) => ({ value: id, label: path }))}
            value={resourceId}
            onChange={setResource}
          />
          <SelectField
            title="Method type"
            options={methodOptions}
            value={method}
            onChange={setMethod}
            error={exists ? error : undefined}
          />
          <TargetFields
            mock
            target={target}
            onChange={setTarget}
            error={field === 'uri' ? error : undefined}
          />
          <SelectField
            title="Authorization"
            options={[
              { value: 'NONE', label: 'None' },
              { value: 'AWS_IAM', label: 'AWS IAM' },
            ]}
            value={authorization}
            onChange={setAuthorization}
          />
        </Stack>
      )}
    </Form>
  );
});

export const DeployApi = forApi(function DeployApiForm({ api, returnTo }) {
  const stages = useRestStages(api);
  const names = (stages.data ?? []).map(({ stageName }) => stageName);
  const [chosen, setChosen] = useState<string>();
  const stage = chosen ?? (names[0] ? `stage:${names[0]}` : 'new');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  return (
    <Form
      title="Deploy API"
      description="Callers of the stage get the resources and methods as they are now."
      submitText="Deploy"
      commands={[
        rest.command('CreateDeployment', {
          restApiId: api.id,
          stageName: stage === 'new' ? name : stage.slice('stage:'.length),
          ...(description && { description }),
        }),
      ]}
      success="Successfully deployed the API."
      returnTo={`${returnTo}?tab=stages`}
    >
      {(error, field) => (
        <Stack>
          <SelectField
            title="Stage"
            query={stages}
            options={[
              ...names.map((value) => ({ value: `stage:${value}`, label: value })),
              { value: 'new', label: '*New stage*' },
            ]}
            value={stage}
            onChange={setChosen}
          />
          {stage === 'new' && (
            <TextField
              title="Stage name"
              value={name}
              onChange={setName}
              error={field === 'stageName' ? error : undefined}
            />
          )}
          <TextField
            title="Deployment description - optional"
            value={description}
            onChange={setDescription}
            error={field === 'description' ? error : undefined}
          />
        </Stack>
      )}
    </Form>
  );
});

export const CreateRoute = forApi(function CreateRouteForm({ api, returnTo }) {
  const integrations = useIntegrations(api);
  const [method, setMethod] = useState<Method>('GET');
  const [path, setPath] = useState('/');
  const [chosen, setChosen] = useState('new');
  const [target, setTarget] = useState<Target>({ type: 'lambda', value: '' });
  const isNew = chosen === 'new';
  return (
    <HttpForm
      title="Create route"
      submitText="Create"
      commands={[
        ...(isNew ? [http.command('CreateIntegration', integrationInput(api.id, target))] : []),
        http.command('CreateRoute', {
          ApiId: api.id,
          RouteKey: `${method} ${path}`,
          Target: `integrations/${isNew ? later : chosen}`,
        }),
      ]}
      fill={(input, [integration]) =>
        integration && 'Target' in input
          ? {
              ...input,
              Target: `integrations/${(integration as Apigatewayv2Outputs['CreateIntegration']).IntegrationId}`,
            }
          : input
      }
      success="Successfully created the route."
      returnTo={returnTo}
    >
      {(error, field) => (
        <Stack>
          <SelectField title="Method" options={methodOptions} value={method} onChange={setMethod} />
          <TextField
            title="Path"
            value={path}
            onChange={setPath}
            constraint="Such as /orders, /orders/{id} or /{proxy+}."
            error={field === 'RouteKey' ? error : undefined}
          />
          <SelectField
            title="Integration"
            query={integrations}
            options={[
              { value: 'new', label: 'Create a new integration' },
              ...(integrations.data ?? []).map(({ IntegrationId, IntegrationUri }) => ({
                value: IntegrationId,
                label: targetText(IntegrationUri),
              })),
            ]}
            value={chosen}
            onChange={setChosen}
          />
          {isNew && (
            <TargetFields
              target={target}
              onChange={setTarget}
              error={field === 'IntegrationUri' ? error : undefined}
            />
          )}
        </Stack>
      )}
    </HttpForm>
  );
});

export const CreateStage = forApi(function CreateStageForm({ api, returnTo }) {
  const stages = useHttpStages(api);
  const [name, setName] = useState('');
  const [autoDeploy, setAutoDeploy] = useState(true);
  const exists = stages.data?.some(({ StageName }) => StageName === name);
  return (
    <HttpForm
      title="Create stage"
      submitText="Create"
      commands={
        exists
          ? 'The API already has this stage.'
          : [
              http.command('CreateStage', {
                ApiId: api.id,
                StageName: name,
                AutoDeploy: autoDeploy,
              }),
            ]
      }
      success={`Successfully created stage ${name}.`}
      returnTo={`${returnTo}?tab=stages`}
    >
      {(error) => (
        <Stack>
          <TextField title="Stage name" value={name} onChange={setName} error={error} />
          <Check checked={autoDeploy} onChange={setAutoDeploy}>
            Enable automatic deployment
          </Check>
        </Stack>
      )}
    </HttpForm>
  );
});

const words = (text: string) => text.split(/[\s,]+/).filter(Boolean);
export const EditCors = forApi(function EditCorsForm({ api, returnTo }) {
  const before = api.http?.CorsConfiguration;
  const join = (values: string[] | undefined) => values?.join(', ') ?? '';
  const [origins, setOrigins] = useState(join(before?.AllowOrigins));
  const [methods, setMethods] = useState(join(before?.AllowMethods));
  const [headers, setHeaders] = useState(join(before?.AllowHeaders));
  const [exposed, setExposed] = useState(join(before?.ExposeHeaders));
  const [age, setAge] = useState(String(before?.MaxAge ?? 0));
  const [credentials, setCredentials] = useState(before?.AllowCredentials ?? false);
  const isEmpty = [origins, methods, headers, exposed].every((text) => words(text).length === 0);
  const list = (title: string, value: string, onChange: (value: string) => void) => (
    <TextField
      title={title}
      value={value}
      onChange={onChange}
      constraint="Separate several with commas."
    />
  );
  return (
    <HttpForm
      title="Configure CORS"
      description="Lets web pages of other addresses call the API. Leave every list empty to turn it off."
      commands={
        isEmpty
          ? before
            ? [http.command('DeleteCorsConfiguration', { ApiId: api.id })]
            : nothing
          : [
              http.command('UpdateApi', {
                ApiId: api.id,
                CorsConfiguration: {
                  AllowOrigins: words(origins),
                  AllowMethods: words(methods),
                  AllowHeaders: words(headers),
                  ExposeHeaders: words(exposed),
                  MaxAge: toNumber(age),
                  AllowCredentials: credentials,
                },
              }),
            ]
      }
      success="Successfully configured CORS."
      returnTo={`${returnTo}?tab=cors`}
    >
      {(error) => (
        <Stack>
          {list('Access-Control-Allow-Origin', origins, setOrigins)}
          {list('Access-Control-Allow-Methods', methods, setMethods)}
          {list('Access-Control-Allow-Headers', headers, setHeaders)}
          {list('Access-Control-Expose-Headers', exposed, setExposed)}
          <TextField
            title="Access-Control-Max-Age (seconds)"
            number
            value={age}
            onChange={setAge}
            error={error}
          />
          <Check checked={credentials} onChange={setCredentials}>
            Access-Control-Allow-Credentials
          </Check>
        </Stack>
      )}
    </HttpForm>
  );
});
