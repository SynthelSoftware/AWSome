import Alert from '@cloudscape-design/components/alert';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import { useConnectionStatus, useSystemConfig } from './api.ts';

export function ConnectionIndicator() {
  const { data, isError } = useConnectionStatus();
  if (isError) return <StatusIndicator type="error">Local server not responding</StatusIndicator>;
  if (!data) return <StatusIndicator type="loading">Checking</StatusIndicator>;
  switch (data.state) {
    case 'connected':
      return <StatusIndicator type="success">Connected</StatusIndicator>;
    case 'unhealthy':
      return <StatusIndicator type="warning">Unexpected answer</StatusIndicator>;
    case 'unreachable':
      return <StatusIndicator type="error">Unreachable</StatusIndicator>;
  }
}

/** Shown on every page while there is no working connection. */
export function ConnectionAlert() {
  const status = useConnectionStatus();
  const config = useSystemConfig();
  const retry = (
    <Button loading={status.isFetching} onClick={() => void status.refetch()}>
      Retry
    </Button>
  );

  if (status.isError) {
    return (
      <Alert type="error" header="The local server is not responding" action={retry}>
        {status.error.message} Check the terminal where you started it. If it stopped, start it
        again with <Box variant="code">awsome</Box>, or with <Box variant="code">npm run dev</Box>{' '}
        in the source code.
      </Alert>
    );
  }
  if (!status.data || status.data.state === 'connected') return null;

  const endpoint = config.data?.endpoint ?? 'the configured endpoint';
  if (status.data.state === 'unhealthy') {
    return (
      <Alert type="warning" header={`Unexpected answer from ${endpoint}`} action={retry}>
        {status.data.message} Another program may be using this port, or the emulator may still be
        starting. Check that <Box variant="code">AWS_ENDPOINT_URL</Box> points to Floci.
      </Alert>
    );
  }
  return (
    <Alert type="error" header={`Cannot reach the emulator at ${endpoint}`} action={retry}>
      <div>
        {status.data.message} ({status.data.code})
      </div>
      <ul>
        <li>
          If Floci is not running, start your Docker engine, then run{' '}
          <Box variant="code">awsome</Box> again, or <Box variant="code">docker compose up -d</Box>{' '}
          in the source code.
        </li>
        <li>
          If it runs somewhere else, set <Box variant="code">AWS_ENDPOINT_URL</Box> and restart the
          local server.
        </li>
      </ul>
    </Alert>
  );
}
