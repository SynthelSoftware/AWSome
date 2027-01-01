import {
  apigatewayInputs,
  apigatewayv2Inputs,
  type ApigatewayOutputs,
  type Apigatewayv2Outputs,
} from '@awsome/shared';
import { request } from 'node:http';
import { expect, test } from 'vitest';
import { emulator, testClient, uniqueName, useCleanup } from '../testClient.ts';

const rest = testClient<ApigatewayOutputs>()('apigateway', apigatewayInputs);
const http = testClient<Apigatewayv2Outputs>()('apigatewayv2', apigatewayv2Inputs);
const cleanup = useCleanup();
const health = 'http://localhost:4566/_floci/health';

/** Asks the emulator with the name of an API in the Host header, which fetch would not send. */
const get = (path: string, host: string) =>
  new Promise<string>((resolve, reject) => {
    request(`${emulator.endpoint}${path}`, { headers: { host } }, (response) => {
      let text = '';
      response.setEncoding('utf8').on('data', (part: string) => (text += part));
      response.on('end', () => resolve(text));
    })
      .on('error', reject)
      .end();
  });

test('a REST API answers after it is deployed', async () => {
  const name = uniqueName();
  const wrong = await rest.refusal('CreateRestApi', {
    name: '',
    endpointConfiguration: { types: ['REGIONAL'] },
  });
  expect(wrong.message).toBe('Enter a name for the API.');
  const { id: restApiId } = await rest.ok('CreateRestApi', {
    name,
    endpointConfiguration: { types: ['REGIONAL'] },
  });
  cleanup(() => rest.ok('DeleteRestApi', { restApiId }));
  await rest.ok('UpdateRestApi', {
    restApiId,
    patchOperations: [
      { op: 'replace', path: '/name', value: `${name}-2` },
      { op: 'replace', path: '/description', value: 'changed' },
    ],
  });
  const resourceArn = `arn:aws:apigateway:eu-west-1::/restapis/${restApiId}`;
  await rest.ok('TagResource', { resourceArn, tags: { team: 'a', stage: 'test' } });
  await rest.ok('UntagResource', { resourceArn, tagKeys: ['team'] });
  const all = (await rest.ok('GetRestApis', { limit: 500 })).items!;
  expect(all.find(({ id }) => id === restApiId)).toMatchObject({
    name: `${name}-2`,
    description: 'changed',
    tags: { stage: 'test' },
  });

  const read = async () =>
    (await rest.ok('GetResources', { restApiId, limit: 500, embed: ['methods'] })).items!;
  const [root] = await read();
  const { id: resourceId } = await rest.ok('CreateResource', {
    restApiId,
    parentId: root!.id,
    pathPart: 'orders',
  });
  const mock = { restApiId, resourceId, httpMethod: 'GET' } as const;
  const proxy = { restApiId, resourceId: root!.id, httpMethod: 'ANY' } as const;
  for (const where of [mock, proxy]) {
    await rest.ok('PutMethod', { ...where, authorizationType: 'NONE', apiKeyRequired: false });
  }
  await rest.ok('PutIntegration', {
    ...mock,
    type: 'MOCK',
    requestTemplates: { 'application/json': '{"statusCode": 200}' },
  });
  await rest.ok('PutMethodResponse', { ...mock, statusCode: '200' });
  await rest.ok('PutIntegrationResponse', {
    ...mock,
    statusCode: '200',
    responseTemplates: { 'application/json': '{"message": "Mock answer"}' },
  });
  await rest.ok('PutIntegration', {
    ...proxy,
    type: 'HTTP_PROXY',
    integrationHttpMethod: 'ANY',
    uri: health,
  });
  await rest.ok('CreateDeployment', { restApiId, stageName: 'dev', description: 'first' });
  expect((await rest.ok('GetStages', { restApiId })).item).toMatchObject([{ stageName: 'dev' }]);
  const url = `${emulator.endpoint}/restapis/${restApiId}/dev/_user_request_`;
  expect(await (await fetch(`${url}/orders`)).json()).toEqual({ message: 'Mock answer' });
  expect(await (await fetch(`${url}/`)).json()).toMatchObject({ status: 'UP' });

  await rest.ok('DeleteMethod', mock);
  await rest.ok('DeleteResource', { restApiId, resourceId });
  expect((await read()).map(({ path }) => path)).toEqual(['/']);
  await rest.ok('DeleteStage', { restApiId, stageName: 'dev' });
  expect((await rest.ok('GetStages', { restApiId })).item ?? []).toEqual([]);
});

test('an HTTP API answers on its routes', async () => {
  const { ApiId } = await http.ok('CreateApi', { Name: uniqueName(), ProtocolType: 'HTTP' });
  cleanup(() => http.ok('DeleteApi', { ApiId }));
  const wrong = await http.refusal('CreateIntegration', {
    ApiId,
    IntegrationType: 'HTTP_PROXY',
    IntegrationUri: 'file:///etc/passwd',
    PayloadFormatVersion: '1.0',
  });
  expect(wrong.message).toContain('begins with http');
  const { IntegrationId } = await http.ok('CreateIntegration', {
    ApiId,
    IntegrationType: 'HTTP_PROXY',
    IntegrationMethod: 'ANY',
    IntegrationUri: health,
    PayloadFormatVersion: '1.0',
  });
  const Target = `integrations/${IntegrationId}`;
  await http.ok('CreateRoute', { ApiId, RouteKey: 'GET /health', Target });
  for (const StageName of ['$default', 'test']) {
    await http.ok('CreateStage', { ApiId, StageName, AutoDeploy: true });
  }
  await http.ok('UpdateApi', {
    ApiId,
    Description: 'changed',
    CorsConfiguration: { AllowOrigins: ['https://example.com'], AllowMethods: ['GET'], MaxAge: 5 },
  });
  const ResourceArn = `arn:aws:apigateway:eu-west-1::/apis/${ApiId}`;
  await http.ok('TagResource', { ResourceArn, Tags: { team: 'a', stage: 'test' } });
  await http.ok('UntagResource', { ResourceArn, TagKeys: ['team'] });
  const read = async () =>
    (await http.ok('GetApis', {})).Items!.find((one) => one.ApiId === ApiId)!;
  const api = await read();
  expect(api).toMatchObject({
    Description: 'changed',
    CorsConfiguration: { AllowOrigins: ['https://example.com'], MaxAge: 5 },
    Tags: { stage: 'test' },
  });
  // The same address without the public name, so the test needs no name server.
  const { host } = new URL(api.ApiEndpoint!);
  expect(host).toContain(ApiId);
  for (const path of ['/health', '/test/health']) {
    expect(await get(path, host)).toContain('"status":"UP"');
  }
  await http.ok('DeleteCorsConfiguration', { ApiId });
  expect((await read()).CorsConfiguration).toBeUndefined();

  const [route] = (await http.ok('GetRoutes', { ApiId })).Items!;
  expect(route).toMatchObject({ RouteKey: 'GET /health', Target });
  await http.ok('DeleteRoute', { ApiId, RouteId: route!.RouteId });
  await http.ok('DeleteIntegration', { ApiId, IntegrationId });
  expect((await http.ok('GetIntegrations', { ApiId })).Items ?? []).toEqual([]);
  await http.ok('DeleteStage', { ApiId, StageName: 'test' });
  expect((await http.ok('GetStages', { ApiId })).Items).toMatchObject([{ StageName: '$default' }]);
});
