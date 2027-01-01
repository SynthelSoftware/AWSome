import { apigatewayInputs, apigatewayv2Inputs } from '@awsome/shared';
import { directOperations } from '../../direct.ts';

export const apigatewayOperations = directOperations({
  inputs: apigatewayInputs,
  reads: /^Get/,
  pageField: 'position',
  load: () => import('@aws-sdk/client-api-gateway'),
  client: ({ clients, region }) => clients.apigateway(region),
});
export const apigatewayv2Operations = directOperations({
  inputs: apigatewayv2Inputs,
  reads: /^Get/,
  pageField: 'NextToken',
  load: () => import('@aws-sdk/client-apigatewayv2'),
  client: ({ clients, region }) => clients.apigatewayv2(region),
});
