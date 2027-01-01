import '@cloudscape-design/global-styles/index.css';
import { identity } from '@awsome/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { Home } from './pages/Home.tsx';
import { NotFound, PageError } from './pages/errors.tsx';
import { Shell } from './Shell.tsx';
import { applyBrand } from './theme.ts';

document.title = identity.displayName;
applyBrand();

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

const router = createBrowserRouter([
  {
    element: <Shell />,
    children: [
      {
        errorElement: <PageError />,
        children: [
          { index: true, element: <Home /> },
          {
            path: 'settings',
            lazy: async () => ({ Component: (await import('./pages/Settings.tsx')).Settings }),
          },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
