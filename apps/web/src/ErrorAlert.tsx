import Alert from '@cloudscape-design/components/alert';
import type { ReactNode } from 'react';
import { ApiFailure } from './api.ts';

interface Props {
  header: string;
  error: Error;
  /** What the user can do about it. */
  children?: ReactNode;
  action?: ReactNode;
}

export function ErrorAlert({ header, error, children, action }: Props) {
  const details = error instanceof ApiFailure ? error.details : undefined;
  return (
    <Alert type="error" header={header} action={action}>
      <div>
        {details && <b>{details.code}: </b>}
        {error.message}
      </div>
      {children && <div>{children}</div>}
      {details && <small>Request ID: {details.requestId}</small>}
    </Alert>
  );
}
