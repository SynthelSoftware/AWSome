import type { ReactNode } from 'react';
import type { Params, RouteObject } from 'react-router';
import { apigateway } from './apigateway/index.tsx';
import { autoscaling } from './autoscaling/index.tsx';
import { cloudformation } from './cloudformation/index.tsx';
import { cloudwatch } from './cloudwatch/index.tsx';
import { dynamodb } from './dynamodb/index.tsx';
import { ec2 } from './ec2/index.tsx';
import { elb } from './elb/index.tsx';
import { iam } from './iam/index.tsx';
import { lambda } from './lambda/index.tsx';
import { rds } from './rds/index.tsx';
import { s3 } from './s3/index.tsx';
import { sns } from './sns/index.tsx';
import { sqs } from './sqs/index.tsx';
import { vpc } from './vpc/index.tsx';

export interface NavigationItem {
  text: string;
  href: string;
  /** The heading it is listed under. */
  section?: string;
}
export interface ServiceDefinition {
  /** Also the first part of every page address in the service. */
  id: string;
  name: string;
  description: string;
  /** Side navigation. The first entry is the service's start page. */
  navigation: [NavigationItem, ...NavigationItem[]];
  /** The ID of the service whose side navigation it shares. */
  partOf?: string;
  /** The service is the same in every Region, so the Region selector does not apply. */
  global?: boolean;
  routes: RouteObject[];
}

/** Route handles feed the breadcrumbs, page title and help panel. */
export interface PageHandle {
  title: string | ((params: Params) => string);
  help?: ReactNode;
}

/** Register a new service here, in the order of the names. Keep its pages lazy. */
export const services: ServiceDefinition[] = [
  apigateway,
  autoscaling,
  cloudformation,
  cloudwatch,
  dynamodb,
  ec2,
  elb,
  iam,
  lambda,
  rds,
  s3,
  sns,
  sqs,
  vpc,
];
