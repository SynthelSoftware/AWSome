import Button from '@cloudscape-design/components/button';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import type { ReactNode } from 'react';
import { ErrorAlert } from '../../../ErrorAlert.tsx';
import { useSetting, type SettingOperation } from '../buckets.ts';

interface Props<Name extends SettingOperation> {
  operation: Name;
  children: (data: NonNullable<ReturnType<typeof useSetting<Name>>['data']> | null) => ReactNode;
}

/** Shows an edit form only once fresh current values are known, so saving cannot undo others. */
export function LoadSetting<Name extends SettingOperation>({ operation, children }: Props<Name>) {
  const setting = useSetting(operation);
  if (setting.isError) {
    return (
      <ErrorAlert
        header="The current settings could not be loaded"
        error={setting.error}
        action={<Button onClick={() => void setting.refetch()}>Retry</Button>}
      />
    );
  }
  if (setting.data === undefined || !setting.isFetchedAfterMount) {
    return <StatusIndicator type="loading">Loading current settings</StatusIndicator>;
  }
  return children(setting.data);
}
