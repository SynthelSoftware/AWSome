import {
  apigatewayInputs,
  apigatewayv2Inputs,
  tagList,
  type ApigatewayOutputs,
  type Apigatewayv2Outputs,
  type HttpApi,
  type RestMethod,
  type RestResource,
} from '@awsome/shared';
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard';
import Link from '@cloudscape-design/components/link';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useSystemConfig } from '../../api.ts';
import { serviceApi } from '../../aws.tsx';
import type { Command } from '../../commands.ts';
import { ConfirmAction } from '../../ConfirmAction.tsx';
import { EditButton, tagsTab } from '../../Detail.tsx';
import { LinkButton } from '../../fields.tsx';
import { formatDate } from '../../format.ts';
import { pathOf, type Kind } from '../../kind.tsx';
import { useRegion } from '../../preferences.ts';
import { ResourceTable } from '../../ResourceTable.tsx';
import { Settings } from '../../Settings.tsx';

export const rest = serviceApi<ApigatewayOutputs>()({
  service: 'apigateway',
  inputs: apigatewayInputs,
  next: ['position', 'position'],
});
export const http = serviceApi<Apigatewayv2Outputs>()({
  service: 'apigatewayv2',
  inputs: apigatewayv2Inputs,
  next: ['NextToken', 'NextToken'],
});

/** A REST or an HTTP API. AWS keeps them apart, but shows them in one list. */
export interface Api {
  id: string;
  name: string;
  type: 'REST' | 'HTTP' | 'WEBSOCKET';
  description: string;
  created: string | undefined;
  endpointType: string;
  tags: Record<string, string>;
  /** Of an HTTP API. */
  http?: HttpApi;
}
const key = ['apis'];
const restKey = [...rest.key, ...key];

/** The region is part of every key, and a change to either kind refreshes both. */
const useRunner = () => ({ ...rest.useRunner(), key: [...rest.key] });
export const onHttp = (command: Command): Command => ({ ...command, service: 'apigatewayv2' });

function useApis() {
  const [region] = useRegion();
  return useQuery({
    queryKey: [...restKey, region],
    queryFn: async ({ signal }): Promise<Api[]> => {
      const [first, second] = await Promise.all([
        rest.all('GetRestApis', region!, { limit: 500 }, (page) => page.items, signal),
        http.all('GetApis', region!, {}, (page) => page.Items, signal),
      ]);
      return [
        ...first.map((api) => ({
          id: api.id,
          name: api.name,
          type: 'REST' as const,
          description: api.description ?? '',
          created: api.createdDate,
          endpointType: api.endpointConfiguration?.types?.[0] ?? 'EDGE',
          tags: api.tags ?? {},
        })),
        ...second.map((api) => ({
          id: api.ApiId,
          name: api.Name,
          type: api.ProtocolType,
          description: api.Description ?? '',
          created: api.CreatedDate,
          endpointType: 'REGIONAL',
          tags: api.Tags ?? {},
          http: api,
        })),
      ];
    },
    enabled: region !== undefined,
  });
}
const endpointTypes: Record<string, string> = {
  REGIONAL: 'Regional',
  EDGE: 'Edge',
  PRIVATE: 'Private',
};

export const apis: Kind<Api> = {
  path: '/apigateway/apis',
  title: 'APIs',
  description: 'An API receives web requests and passes them to functions or other addresses.',
  singular: 'API',
  plural: 'APIs',
  useRunner,
  useList: useApis,
  keyOf: ({ id }) => id,
  nameOf: ({ name }) => name,
  create: { href: '/apigateway/create-api' },
  buttons: (one) =>
    one && (
      <LinkButton href={`${pathOf(apis, one)}/${one.type === 'REST' ? 'deploy' : 'create-route'}`}>
        {one.type === 'REST' ? 'Deploy API' : 'Create route'}
      </LinkButton>
    ),
  pages: [
    ['Edit', 'edit'],
    ['Manage tags', 'tags'],
  ],
  remove: ({ id, name, type }) => [
    {
      ...(type === 'REST'
        ? rest.command('DeleteRestApi', { restApiId: id })
        : onHttp(http.command('DeleteApi', { ApiId: id }))),
      text: `Delete API ${name} with its routes and stages`,
    },
  ],
  columns: [
    { id: 'description', header: 'Description', cell: ({ description }) => description || '-' },
    { id: 'id', header: 'ID', cell: ({ id }) => id },
    { id: 'protocol', header: 'Protocol', cell: ({ type }) => type, sortingField: 'type' },
    {
      id: 'endpoint',
      header: 'API endpoint type',
      cell: ({ endpointType }) => endpointTypes[endpointType] ?? endpointType,
    },
    {
      id: 'created',
      header: 'Created',
      cell: ({ created }) => formatDate(created),
      sortingField: 'created',
    },
  ],
  summary: (item) => [
    { label: 'API ID', value: item.id },
    { label: 'Protocol', value: item.type },
    { label: 'Endpoint type', value: endpointTypes[item.endpointType] ?? item.endpointType },
    { label: 'Description', value: item.description || '-' },
    { label: 'Created', value: formatDate(item.created) },
  ],
  tabs: (item) => {
    const path = pathOf(apis, item);
    const tags = tagsTab(tagList(item.tags), path);
    if (item.type === 'REST') {
      return [
        { id: 'resources', label: 'Resources', content: <Resources api={item} path={path} /> },
        { id: 'stages', label: 'Stages', content: <RestStages api={item} path={path} /> },
        tags,
      ];
    }
    return [
      { id: 'routes', label: 'Routes', content: <Routes api={item} path={path} /> },
      {
        id: 'integrations',
        label: 'Integrations',
        content: <Integrations api={item} path={path} />,
      },
      { id: 'stages', label: 'Stages', content: <HttpStages api={item} path={path} /> },
      { id: 'cors', label: 'CORS', content: <Cors api={item} path={path} /> },
      tags,
    ];
  },
};

interface TabProps {
  api: Api;
  path: string;
}
interface RemoveProps {
  what: string;
  name: string | undefined;
  command: Command | undefined;
  disabledReason?: string | undefined;
  children: string;
}
const Remove = ({ what, name, command, disabledReason, children }: RemoveProps) => (
  <ConfirmAction
    runner={useRunner()}
    button="Delete"
    disabled={!command}
    disabledReason={disabledReason}
    title={`Delete ${what}?`}
    commands={command ? [command] : []}
    success={`Successfully deleted the ${what}.`}
  >
    <b>{name}</b> {children}
  </ConfirmAction>
);

/** "arn:aws:apigateway:…/functions/arn:aws:lambda:…:function:orders/invocations" → "orders" */
export const targetText = (uri = '') =>
  /:function:([\w-]+)/.exec(uri)?.[1] ? `Lambda: ${/:function:([\w-]+)/.exec(uri)![1]}` : uri;

const useNested = <Item,>(
  api: Api,
  name: string,
  load: (region: string, signal: AbortSignal) => Promise<Item[]>,
) => {
  const [region] = useRegion();
  return useQuery({
    queryKey: [...restKey, region, api.id, name],
    queryFn: ({ signal }) => load(region!, signal),
    enabled: region !== undefined,
  });
};
export const useRestResources = (api: Api) =>
  useNested(api, 'resources', (region, signal) =>
    rest.all(
      'GetResources',
      region,
      { restApiId: api.id, limit: 500, embed: ['methods'] },
      (page) => page.items,
      signal,
    ),
  );
interface Row {
  id: string;
  path: string;
  resource: RestResource;
  method: RestMethod | undefined;
}
function Resources({ api, path }: TabProps) {
  const query = useRestResources(api);
  // One row for each method, and one for a resource that has none.
  const rows = query.data
    ?.toSorted((a, b) => a.path.localeCompare(b.path))
    .flatMap((resource): Row[] => {
      const methods = Object.values(resource.resourceMethods ?? {});
      const common = { resource, path: resource.path };
      return methods.length
        ? methods.map((method) => ({
            ...common,
            id: `${resource.id} ${method.httpMethod}`,
            method,
          }))
        : [{ ...common, id: resource.id, method: undefined }];
    });
  return (
    <ResourceTable
      id="apigateway.resources"
      title="Resources"
      description="Changes reach callers after the API is deployed to a stage."
      singular="resource"
      plural="resources"
      query={{ ...query, data: rows } as UseQueryResult<Row[]>}
      selection="single"
      unsorted
      keyOf={({ id }) => id}
      nameOf={({ path: name, method }) => `${method?.httpMethod ?? ''} ${name}`}
      actions={([one]) => {
        const ids = one && { restApiId: api.id, resourceId: one.resource.id };
        return (
          <>
            <Remove
              what={one?.method ? 'method' : 'resource'}
              name={`${one?.method?.httpMethod ?? ''} ${one?.path ?? ''}`}
              disabledReason={
                one && !one.method && one.path === '/'
                  ? 'The root resource goes with its API.'
                  : undefined
              }
              command={
                !one || (!one.method && one.path === '/')
                  ? undefined
                  : one.method
                    ? rest.command('DeleteMethod', {
                        ...ids!,
                        httpMethod: one.method.httpMethod as 'GET',
                      })
                    : rest.command('DeleteResource', ids!)
              }
            >
              no longer answers after the next deployment. Resources below it go too.
            </Remove>
            <EditButton href={`${path}/create-method`}>Create method</EditButton>
            <EditButton href={`${path}/create-resource`}>Create resource</EditButton>
          </>
        );
      }}
      columns={[
        { id: 'path', header: 'Path', cell: ({ path: name }) => name },
        { id: 'method', header: 'Method', cell: ({ method }) => method?.httpMethod ?? '-' },
        {
          id: 'integration',
          header: 'Integration',
          cell: ({ method }) => {
            const { type, uri } = method?.methodIntegration ?? {};
            return type === 'MOCK' ? 'Mock' : targetText(uri) || '-';
          },
        },
        {
          id: 'authorization',
          header: 'Authorization',
          cell: ({ method }) => method?.authorizationType ?? '-',
        },
      ]}
    />
  );
}

const InvokeUrl = ({ url }: { url: string }) => (
  <>
    <Link href={url} external externalIconAriaLabel="Opens in a new tab">
      {url}
    </Link>{' '}
    <CopyToClipboard
      variant="icon"
      copyButtonAriaLabel="Copy invoke URL"
      textToCopy={url}
      copySuccessText="Invoke URL copied"
      copyErrorText="The invoke URL could not be copied"
    />
  </>
);

export const useRestStages = (api: Api) =>
  useNested(
    api,
    'stages',
    async (region, signal) =>
      (await rest.call('GetStages', region, { restApiId: api.id }, signal)).item ?? [],
  );
function RestStages({ api, path }: TabProps) {
  const endpoint = useSystemConfig().data?.endpoint ?? '';
  return (
    <ResourceTable
      id="apigateway.stages"
      title="Stages"
      description="A stage is a deployed version of the API with its own address."
      singular="stage"
      plural="stages"
      query={useRestStages(api)}
      selection="single"
      keyOf={({ stageName }) => stageName}
      nameOf={({ stageName }) => stageName}
      actions={([one]) => (
        <>
          <Remove
            what="stage"
            name={one?.stageName}
            command={
              one && rest.command('DeleteStage', { restApiId: api.id, stageName: one.stageName })
            }
          >
            and its address stop answering.
          </Remove>
          <EditButton href={`${path}/deploy`}>Deploy API</EditButton>
        </>
      )}
      columns={[
        { id: 'name', header: 'Stage name', cell: ({ stageName }) => stageName },
        {
          id: 'url',
          header: 'Invoke URL',
          cell: ({ stageName }) => (
            // The address of the emulator. The root has a slash at the end, other paths follow it.
            <InvokeUrl url={`${endpoint}/restapis/${api.id}/${stageName}/_user_request_/`} />
          ),
        },
        { id: 'deployment', header: 'Deployment', cell: ({ deploymentId }) => deploymentId ?? '-' },
        {
          id: 'updated',
          header: 'Last updated',
          cell: ({ lastUpdatedDate }) => formatDate(lastUpdatedDate),
        },
      ]}
    />
  );
}

export const useIntegrations = (api: Api) =>
  useNested(api, 'integrations', (region, signal) =>
    http.all('GetIntegrations', region, { ApiId: api.id }, (page) => page.Items, signal),
  );
const useRoutes = (api: Api) =>
  useNested(api, 'routes', (region, signal) =>
    http.all('GetRoutes', region, { ApiId: api.id }, (page) => page.Items, signal),
  );
const integrationOf = (target = '') => target.replace('integrations/', '');

function Routes({ api, path }: TabProps) {
  const integrations = useIntegrations(api).data;
  return (
    <ResourceTable
      id="apigateway.routes"
      title="Routes"
      description="A route sends the requests for one method and path to an integration."
      singular="route"
      plural="routes"
      query={useRoutes(api)}
      selection="single"
      keyOf={({ RouteId }) => RouteId}
      nameOf={({ RouteKey }) => RouteKey}
      actions={([one]) => (
        <>
          <Remove
            what="route"
            name={one?.RouteKey}
            command={
              one && onHttp(http.command('DeleteRoute', { ApiId: api.id, RouteId: one.RouteId }))
            }
          >
            no longer answers. Its integration stays.
          </Remove>
          <EditButton href={`${path}/create-route`}>Create route</EditButton>
        </>
      )}
      columns={[
        { id: 'key', header: 'Route', cell: ({ RouteKey }) => RouteKey, sortingField: 'RouteKey' },
        {
          id: 'target',
          header: 'Integration',
          cell: ({ Target }) =>
            targetText(
              integrations?.find((one) => one.IntegrationId === integrationOf(Target))
                ?.IntegrationUri,
            ) || '-',
        },
        {
          id: 'authorization',
          header: 'Authorization',
          cell: ({ AuthorizationType }) => AuthorizationType ?? 'NONE',
        },
      ]}
    />
  );
}

function Integrations({ api, path }: TabProps) {
  const routes = useRoutes(api).data;
  const routesOf = (id: string | undefined) =>
    routes?.filter(({ Target }) => integrationOf(Target) === id) ?? [];
  return (
    <ResourceTable
      id="apigateway.integrations"
      title="Integrations"
      singular="integration"
      plural="integrations"
      query={useIntegrations(api)}
      selection="single"
      keyOf={({ IntegrationId }) => IntegrationId}
      nameOf={({ IntegrationUri = '' }) => targetText(IntegrationUri)}
      actions={([one]) => {
        const used = routesOf(one?.IntegrationId).length > 0;
        return (
          <>
            <Remove
              what="integration"
              name={targetText(one?.IntegrationUri)}
              disabledReason={used ? 'Delete the routes that use it first.' : undefined}
              command={
                one && !used
                  ? onHttp(
                      http.command('DeleteIntegration', {
                        ApiId: api.id,
                        IntegrationId: one.IntegrationId,
                      }),
                    )
                  : undefined
              }
            >
              is removed from the API. The target itself stays.
            </Remove>
            <EditButton href={`${path}/create-route`}>Create route</EditButton>
          </>
        );
      }}
      columns={[
        {
          id: 'target',
          header: 'Target',
          cell: ({ IntegrationUri }) => targetText(IntegrationUri),
        },
        {
          id: 'type',
          header: 'Type',
          cell: ({ IntegrationType }) => (IntegrationType === 'AWS_PROXY' ? 'Lambda' : 'HTTP'),
        },
        {
          id: 'routes',
          header: 'Routes',
          cell: ({ IntegrationId }) =>
            routesOf(IntegrationId)
              .map(({ RouteKey }) => RouteKey)
              .join(', ') || '-',
        },
        { id: 'id', header: 'Integration ID', cell: ({ IntegrationId }) => IntegrationId },
      ]}
    />
  );
}

export const useHttpStages = (api: Api) =>
  useNested(api, 'stages', (region, signal) =>
    http.all('GetStages', region, { ApiId: api.id }, (page) => page.Items, signal),
  );
function HttpStages({ api, path }: TabProps) {
  const endpoint = api.http?.ApiEndpoint ?? '';
  return (
    <ResourceTable
      id="apigateway.http.stages"
      title="Stages"
      singular="stage"
      plural="stages"
      query={useHttpStages(api)}
      selection="single"
      keyOf={({ StageName }) => StageName}
      nameOf={({ StageName }) => StageName}
      actions={([one]) => (
        <>
          <Remove
            what="stage"
            name={one?.StageName}
            command={
              one &&
              onHttp(http.command('DeleteStage', { ApiId: api.id, StageName: one.StageName }))
            }
          >
            and its address stop answering.
          </Remove>
          <EditButton href={`${path}/create-stage`}>Create stage</EditButton>
        </>
      )}
      columns={[
        { id: 'name', header: 'Stage name', cell: ({ StageName }) => StageName },
        {
          id: 'url',
          header: 'Invoke URL',
          cell: ({ StageName }) => (
            <InvokeUrl
              url={StageName === '$default' ? `${endpoint}/` : `${endpoint}/${StageName}/`}
            />
          ),
        },
        {
          id: 'auto',
          header: 'Auto-deploy',
          cell: ({ AutoDeploy }) => (AutoDeploy ? 'Enabled' : 'Disabled'),
        },
        {
          id: 'updated',
          header: 'Last updated',
          cell: ({ LastUpdatedDate }) => formatDate(LastUpdatedDate),
        },
      ]}
    />
  );
}

function Cors({ api, path }: TabProps) {
  const cors = api.http?.CorsConfiguration;
  const list = (values: string[] | undefined) => values?.join(', ') || '-';
  return (
    <Settings
      title="Cross-origin resource sharing (CORS)"
      edit={`${path}/cors`}
      items={
        cors
          ? [
              { label: 'Access-Control-Allow-Origin', value: list(cors.AllowOrigins) },
              { label: 'Access-Control-Allow-Methods', value: list(cors.AllowMethods) },
              { label: 'Access-Control-Allow-Headers', value: list(cors.AllowHeaders) },
              { label: 'Access-Control-Expose-Headers', value: list(cors.ExposeHeaders) },
              { label: 'Access-Control-Max-Age', value: cors.MaxAge ?? '-' },
              {
                label: 'Access-Control-Allow-Credentials',
                value: cors.AllowCredentials ? 'Yes' : 'No',
              },
            ]
          : []
      }
    />
  );
}
