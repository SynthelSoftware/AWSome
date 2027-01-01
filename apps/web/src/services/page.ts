import type { ComponentType, ReactNode } from 'react';
import type { RouteObject } from 'react-router';
import type { PageHandle } from './index.ts';

/** One lazy-loaded page with its breadcrumb title and help. */
export function page(
  path: string,
  title: PageHandle['title'],
  load: () => Promise<ComponentType>,
  help?: ReactNode,
): RouteObject {
  const handle: PageHandle = { title, ...(help && { help }) };
  return { path, handle, lazy: async () => ({ Component: await load() }) };
}
