import Button from '@cloudscape-design/components/button';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ErrorAlert } from './ErrorAlert.tsx';

interface Props<Data> {
  query: UseQueryResult<Data>;
  /** For messages, such as "user". */
  what: string;
  /** Waits for values loaded just now. Edit forms need this, so saving cannot undo newer changes. */
  fresh?: boolean;
  children: (data: Data) => ReactNode;
}

export function Load<Data>({ query, what, fresh = false, children }: Props<Data>) {
  if (query.isError) {
    return (
      <ErrorAlert
        header={`The ${what} could not be loaded`}
        error={query.error}
        action={<Button onClick={() => void query.refetch()}>Retry</Button>}
      />
    );
  }
  if (query.data === undefined || (fresh && !query.isFetchedAfterMount)) {
    return <StatusIndicator type="loading">Loading {what}</StatusIndicator>;
  }
  return children(query.data);
}
