import Alert from '@cloudscape-design/components/alert';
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
      AWSome shares anonymous usage data with Synthel to help improve it. You can change this in the
      settings at any time.
      {change.isError && ` It could not be turned off: ${change.error.message}`}
    </Alert>
  );
}
