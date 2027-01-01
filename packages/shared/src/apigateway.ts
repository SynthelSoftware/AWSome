import { z } from './zod.ts';

const id = z.string().regex(/^[\w-]+$/);
const restApiId = id;
const resourceId = id;
const ApiId = id;
const limit = z.literal(500).optional();
const position = z.string().min(1).optional();
const NextToken = z.string().min(1).optional();
const apiName = z
  .string()
  .min(1, 'Enter a name for the API.')
  .max(128, 'The name must be at most 128 characters.');
const description = z
  .string()
  .max(1024, 'The description must be at most 1,024 characters.')
  .optional();
const stage = z
  .string()
  .min(1, 'Enter a name for the stage.')
  .max(128, 'The name must be at most 128 characters.')
  .regex(
    /^(\$default|[\w-]+)$/,
    'The name can contain only letters, numbers, hyphens and underscores.',
  );
const url = z.string().regex(/^https?:\/\/\S+$/, 'Enter a URL that begins with http or https.');
export const httpMethods = [
  'ANY',
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
] as const;
const method = z.enum(httpMethods, 'Choose a method.');
const tags = z.record(z.string(), z.string());
const resourceArn = z.string().startsWith('arn:');
const patch = (path: z.ZodType<string>) =>
  z.array(z.strictObject({ op: z.literal('replace'), path, value: z.string() })).min(1);
const oneMethod = { restApiId, resourceId, httpMethod: method };

/** REST APIs, which AWS calls version 1. */
export const apigatewayInputs = {
  GetRestApis: z.strictObject({ limit, position }),
  CreateRestApi: z.strictObject({
    name: apiName,
    description,
    endpointConfiguration: z.strictObject({
      types: z.tuple([z.enum(['REGIONAL', 'EDGE', 'PRIVATE'])]),
    }),
  }),
  UpdateRestApi: z.strictObject({
    restApiId,
    patchOperations: patch(z.enum(['/name', '/description'])),
  }),
  DeleteRestApi: z.strictObject({ restApiId }),
  GetResources: z.strictObject({
    restApiId,
    limit,
    position,
    embed: z.tuple([z.literal('methods')]),
  }),
  CreateResource: z.strictObject({
    restApiId,
    parentId: z.string().min(1, 'Choose the resource it is below.'),
    pathPart: z
      .string()
      .min(1, 'Enter a name for the resource.')
      .regex(
        /^([\w.:-]+|\{[\w.-]+\+?\})$/,
        'Use letters, numbers and . _ : - or a parameter in braces, such as {id}.',
      ),
  }),
  DeleteResource: z.strictObject({ restApiId, resourceId }),
  PutMethod: z.strictObject({
    ...oneMethod,
    authorizationType: z.enum(['NONE', 'AWS_IAM']),
    apiKeyRequired: z.boolean(),
  }),
  PutIntegration: z
    .strictObject({
      ...oneMethod,
      type: z.enum(['AWS_PROXY', 'HTTP_PROXY', 'MOCK']),
      integrationHttpMethod: method.optional(),
      uri: z.string().min(1).optional(),
      requestTemplates: z.record(z.string(), z.string()).optional(),
    })
    .superRefine(({ type, uri = '' }, context) => {
      const message =
        type === 'HTTP_PROXY' && !url.safeParse(uri).success
          ? 'Enter a URL that begins with http or https.'
          : type === 'AWS_PROXY' && !/:lambda:path\/[\d-]+\/functions\/arn:/.test(uri)
            ? 'Choose a function.'
            : undefined;
      if (message) context.addIssue({ code: 'custom', message, path: ['uri'] });
    }),
  PutMethodResponse: z.strictObject({ ...oneMethod, statusCode: z.literal('200') }),
  PutIntegrationResponse: z.strictObject({
    ...oneMethod,
    statusCode: z.literal('200'),
    responseTemplates: z.record(z.string(), z.string()),
  }),
  DeleteMethod: z.strictObject(oneMethod),
  CreateDeployment: z.strictObject({ restApiId, stageName: stage, description }),
  GetStages: z.strictObject({ restApiId }),
  DeleteStage: z.strictObject({ restApiId, stageName: stage }),
  TagResource: z.strictObject({ resourceArn, tags }),
  UntagResource: z.strictObject({ resourceArn, tagKeys: z.array(z.string()).min(1) }),
};
export type ApigatewayInput<Name extends keyof typeof apigatewayInputs> = z.input<
  (typeof apigatewayInputs)[Name]
>;

const routeKey = z
  .string()
  .regex(
    /^(\$default|(ANY|GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) \/\S*)$/,
    'The path must begin with a slash and contain no spaces.',
  );
const allowed = z.array(z.string().min(1)).max(100);
/** HTTP APIs, which AWS calls version 2. */
export const apigatewayv2Inputs = {
  GetApis: z.strictObject({ NextToken }),
  CreateApi: z.strictObject({
    Name: apiName,
    ProtocolType: z.literal('HTTP'),
    Description: description,
  }),
  UpdateApi: z.strictObject({
    ApiId,
    Name: apiName.optional(),
    Description: description,
    CorsConfiguration: z
      .strictObject({
        AllowOrigins: allowed,
        AllowMethods: allowed,
        AllowHeaders: allowed,
        ExposeHeaders: allowed,
        MaxAge: z
          .int('Enter the number of seconds.')
          .min(-1)
          .max(86_400, 'The maximum age must be at most 86,400 seconds.'),
        AllowCredentials: z.boolean(),
      })
      .partial()
      .refine(
        (cors) => !cors.AllowCredentials || !cors.AllowOrigins?.includes('*'),
        'Credentials cannot be allowed for every origin.',
      )
      .optional(),
  }),
  DeleteCorsConfiguration: z.strictObject({ ApiId }),
  DeleteApi: z.strictObject({ ApiId }),
  GetRoutes: z.strictObject({ ApiId, NextToken }),
  CreateRoute: z.strictObject({
    ApiId,
    RouteKey: routeKey,
    Target: z.string().startsWith('integrations/').optional(),
  }),
  DeleteRoute: z.strictObject({ ApiId, RouteId: id }),
  GetIntegrations: z.strictObject({ ApiId, NextToken }),
  CreateIntegration: z
    .strictObject({
      ApiId,
      IntegrationType: z.enum(['AWS_PROXY', 'HTTP_PROXY']),
      IntegrationMethod: method.optional(),
      IntegrationUri: z.string(),
      PayloadFormatVersion: z.enum(['1.0', '2.0']),
    })
    .superRefine(({ IntegrationType, IntegrationUri }, context) => {
      const isRight =
        IntegrationType === 'AWS_PROXY'
          ? /^arn:[\w-]+:lambda:/.test(IntegrationUri)
          : url.safeParse(IntegrationUri).success;
      if (!isRight) {
        const message =
          IntegrationType === 'AWS_PROXY'
            ? 'Choose a function.'
            : 'Enter a URL that begins with http or https.';
        context.addIssue({ code: 'custom', message, path: ['IntegrationUri'] });
      }
    }),
  DeleteIntegration: z.strictObject({ ApiId, IntegrationId: id }),
  GetStages: z.strictObject({ ApiId, NextToken }),
  CreateStage: z.strictObject({
    ApiId,
    StageName: stage,
    AutoDeploy: z.boolean(),
    Description: description,
  }),
  DeleteStage: z.strictObject({ ApiId, StageName: stage }),
  TagResource: z.strictObject({ ResourceArn: resourceArn, Tags: tags }),
  UntagResource: z.strictObject({
    ResourceArn: resourceArn,
    TagKeys: z.array(z.string()).min(1),
  }),
};
export type Apigatewayv2Input<Name extends keyof typeof apigatewayv2Inputs> = z.input<
  (typeof apigatewayv2Inputs)[Name]
>;

export interface RestApi {
  id: string;
  name: string;
  description?: string;
  createdDate?: string;
  endpointConfiguration?: { types?: string[] };
  tags?: Record<string, string>;
}
export interface RestMethod {
  httpMethod: string;
  authorizationType?: string;
  methodIntegration?: { type: string; uri?: string; httpMethod?: string };
}
export interface RestResource {
  id: string;
  parentId?: string;
  path: string;
  pathPart?: string;
  resourceMethods?: Record<string, RestMethod>;
}
export interface ApigatewayOutputs {
  GetRestApis: { items?: RestApi[]; position?: string };
  CreateRestApi: RestApi;
  GetResources: { items?: RestResource[]; position?: string };
  CreateResource: RestResource;
  CreateDeployment: { id: string };
  GetStages: {
    item?: {
      stageName: string;
      deploymentId?: string;
      description?: string;
      lastUpdatedDate?: string;
    }[];
  };
}
export interface HttpApi {
  ApiId: string;
  Name: string;
  Description?: string;
  ProtocolType: 'HTTP' | 'WEBSOCKET';
  ApiEndpoint?: string;
  CreatedDate?: string;
  Tags?: Record<string, string>;
  CorsConfiguration?: {
    AllowOrigins?: string[];
    AllowMethods?: string[];
    AllowHeaders?: string[];
    ExposeHeaders?: string[];
    MaxAge?: number;
    AllowCredentials?: boolean;
  };
}
export interface HttpIntegration {
  IntegrationId: string;
  IntegrationType: string;
  IntegrationUri?: string;
  IntegrationMethod?: string;
}
interface Paged {
  NextToken?: string;
}
export interface Apigatewayv2Outputs {
  GetApis: Paged & { Items?: HttpApi[] };
  CreateApi: HttpApi;
  GetRoutes: Paged & {
    Items?: { RouteId: string; RouteKey: string; Target?: string; AuthorizationType?: string }[];
  };
  GetIntegrations: Paged & { Items?: HttpIntegration[] };
  CreateIntegration: HttpIntegration;
  GetStages: Paged & {
    Items?: {
      StageName: string;
      AutoDeploy?: boolean;
      Description?: string;
      LastUpdatedDate?: string;
    }[];
  };
}
