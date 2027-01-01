import { identity } from '@awsome/shared';
import Button from '@cloudscape-design/components/button';
import Checkbox from '@cloudscape-design/components/checkbox';
import FormField from '@cloudscape-design/components/form-field';
import Input from '@cloudscape-design/components/input';
import Modal from '@cloudscape-design/components/modal';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useState } from 'react';
import { useSetTelemetry, useTelemetry } from './api.ts';
import { maxName, usePreference } from './preferences.ts';

/** Asks what was not answered yet: a name, and whether to share usage data. */
export function Welcome() {
  const [userName, setUserName] = usePreference('userName');
  const { data, isPending } = useTelemetry();
  const change = useSetTelemetry();
  const [typed, setTyped] = useState<string>();
  const [share, setShare] = useState(false);
  const [closed, setClosed] = useState(false);
  const asksToShare = Boolean(data?.available && !data.decided);
  if (isPending || closed || (userName !== null && !asksToShare)) return null;

  const name = typed ?? userName ?? '';
  const finish = (newName: string, agreed: boolean) => {
    // If the answer cannot be stored, nothing is shared, and the next visit asks again.
    if (asksToShare) change.mutate(agreed);
    setUserName(newName);
    setClosed(true);
  };
  return (
    <Modal
      visible
      header={`Welcome to ${identity.displayName}`}
      closeAriaLabel="Skip"
      onDismiss={() => finish(userName ?? '', false)}
      footer={
        <Button variant="primary" form="welcome" formAction="submit">
          Continue
        </Button>
      }
    >
      <form
        id="welcome"
        onSubmit={(event) => {
          event.preventDefault();
          finish(name.trim(), share);
        }}
      >
        <SpaceBetween size="l">
          <FormField label="What is your name?">
            <Input
              autoFocus
              value={name}
              onChange={({ detail }) => setTyped(detail.value.slice(0, maxName))}
            />
          </FormField>
          {asksToShare && (
            <Checkbox
              checked={share}
              onChange={({ detail }) => setShare(detail.checked)}
              description="Optional. Helps to improve AWSome. Never includes your name, credentials, files or resources."
            >
              Share anonymous usage data with Synthel
            </Checkbox>
          )}
        </SpaceBetween>
      </form>
    </Modal>
  );
}
