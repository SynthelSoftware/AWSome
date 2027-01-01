import type { ReactNode } from 'react';
import type { RouteObject } from 'react-router';
import type { Kind } from '../kind.tsx';
import { resource } from './page.ts';

/** The list and detail pages of one kind of resource, loaded when first opened. */
export function kindRoutes<Item>(
  path: string,
  title: string,
  help: ReactNode,
  load: () => Promise<Kind<Item>>,
  pages: RouteObject[] = [],
): RouteObject {
  const show = (which: 'KindList' | 'KindDetail') => async () => {
    const [shared, kind] = await Promise.all([import('../kind.tsx'), load()]);
    const Page = shared[which];
    return { Component: () => <Page kind={kind} /> };
  };
  return resource(path, title, help, 'id', show('KindList'), show('KindDetail'), pages);
}
