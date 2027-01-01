import type { ReactNode } from 'react';
import type { Params, RouteObject } from 'react-router';
import { ec2 } from './ec2/index.tsx';
import { iam } from './iam/index.tsx';
import { s3 } from './s3/index.tsx';
import { vpc } from './vpc/index.tsx';

export interface ServiceDefinition {
  /** Also the first part of every page address in the service. */
  id: string;
  name: string;
  description: string;
  /** Side navigation. The first entry is the service's start page. */
  navigation: [{ text: string; href: string }, ...{ text: string; href: string }[]];
  /** The service is the same in every Region, so the Region selector does not apply. */
  global?: boolean;
  routes: RouteObject[];
}

/** Route handles feed the breadcrumbs, page title and help panel. */
export interface PageHandle {
  title: string | ((params: Params) => string);
  help?: ReactNode;
}

/** Register a new service here. Keep its pages lazy. */
export const services: ServiceDefinition[] = [s3, iam, vpc, ec2];
