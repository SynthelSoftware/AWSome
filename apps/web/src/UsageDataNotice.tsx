import Alert from '@cloudscape-design/components/alert';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import { useSetTelemetry, useTelemetry } from './api.ts';
import { usePreference } from './preferences.ts';

/** Shown until it is closed, so that nobody shares data without knowing. */
export function UsageDataNotice() {
  const { data } = useTelemetry();
  const change = useSetTelemetry();
  const [seen, setSeen] = usePreference('usageDataNotice');
  if (!data?.enabled || seen) return null;
  return (
    <Alert
      type="info"
      dismissible
      dismissAriaLabel="Close"
      onDismiss={() => setSeen('1')}
      action={
        <Button
          loading={change.isPending}
          onClick={() => change.mutate(false, { onSuccess: () => setSeen('1') })}
        >
          Turn off
        </Button>
      }
    >
      AWSome shares anonymous usage data with Synthel to help improve it. To turn this off later,
      set <Box variant="code">DO_NOT_TRACK=1</Box>.
      {change.isError && ` It could not be turned off: ${change.error.message}`}
    </Alert>
  );
}
