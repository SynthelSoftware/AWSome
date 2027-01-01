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

/** A list page with the detail page of one resource, and that resource's own pages, below it. */
export function resource(
  path: string,
  title: string,
  help: ReactNode,
  param: string,
  list: RouteObject['lazy'],
  detail: RouteObject['lazy'],
  pages: RouteObject[],
): RouteObject {
  return {
    path,
    handle: { title, help } satisfies PageHandle,
    children: [
      { index: true, lazy: list! },
      {
        path: `:${param}`,
        // In an ARN, the last part is the name.
        handle: {
          title: (params) => params[param]?.split('/').at(-1) ?? '',
        } satisfies PageHandle,
        children: [{ index: true, lazy: detail! }, ...pages],
      },
    ],
  };
}
