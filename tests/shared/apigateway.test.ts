import { expect, test } from 'vitest';
import { apigatewayInputs } from '../../packages/shared/src/apigateway.ts';

test('a method of a REST API needs a function, and takes the address of one', () => {
  const check = (functionArn: string) =>
    apigatewayInputs.PutIntegration.safeParse({
      restApiId: 'a1b2c3',
      resourceId: 'd4e5f6',
      httpMethod: 'GET',
      type: 'AWS_PROXY',
      integrationHttpMethod: 'POST',
      uri: `arn:aws:apigateway:us-east-1:lambda:path/2015-03-31/functions/${functionArn}/invocations`,
    }).error?.issues[0]?.message;
  expect(check('arn:aws:lambda:us-east-1:000000000000:function:orders')).toBeUndefined();
  expect(check('')).toBe('Choose a function.');
});
