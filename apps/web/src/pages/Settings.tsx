import { identity } from '@awsome/shared';
import Alert from '@cloudscape-design/components/alert';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import FormField from '@cloudscape-design/components/form-field';
import Header from '@cloudscape-design/components/header';
import Input from '@cloudscape-design/components/input';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import RadioGroup from '@cloudscape-design/components/radio-group';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Link from '@cloudscape-design/components/link';
import Toggle from '@cloudscape-design/components/toggle';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { setTelemetry, telemetryKey, useSystemConfig, useTelemetry } from '../api.ts';
import { maxName, usePreference, useTheme, type Theme } from '../preferences.ts';

export function Settings() {
  const { theme, setTheme } = useTheme();
  const config = useSystemConfig();

  return (
    <ContentLayout header={<Header variant="h1">Settings</Header>}>
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Appearance</Header>}>
          <FormField label="Theme">
            <RadioGroup
              value={theme}
              onChange={({ detail }) => setTheme(detail.value as Theme)}
              items={[
                { value: 'system', label: 'Match system' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
          </FormField>
        </Container>
        <Container header={<Header variant="h2">Your name</Header>}>
          <NameSetting />
        </Container>
        <UsageData />
        <Container
          header={
            <Header
              variant="h2"
              description="Read only. Change these with environment variables or flags, then restart the server."
            >
              Local server
            </Header>
          }
        >
          <KeyValuePairs
            columns={3}
            items={[
              { label: 'Emulator endpoint', value: config.data?.endpoint ?? '-' },
              { label: 'Initial region', value: config.data?.defaultRegion ?? '-' },
              { label: 'Version', value: identity.version },
            ]}
          />
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

/** Off until someone turns it on. Absent when this build has no place to send to. */
function UsageData() {
  const queryClient = useQueryClient();
  const { data } = useTelemetry();
  const change = useMutation({
    mutationFn: setTelemetry,
    onSuccess: (status) => queryClient.setQueryData(telemetryKey, status),
  });
  if (!data?.available) return null;
  return (
    <Container
      header={
        <Header variant="h2" description="Helps Synthel to decide what to improve. Off by default.">
          Usage data
        </Header>
      }
    >
      <SpaceBetween size="s">
        <Toggle
          checked={data.enabled}
          disabled={change.isPending}
          onChange={({ detail }) => change.mutate(detail.checked)}
        >
          Share anonymous usage data with Synthel
        </Toggle>
        {change.isError && <Alert type="error">{change.error.message}</Alert>}
        <ul>
          <li>
            Sent to PostHog in the EU: a random installation ID, system type and size, time zone,
            the versions of AWSome, Node.js, npm, Docker and Floci, and how often each operation
            ran, failed and how long it took.
          </li>
          <li>
            Never sent: names, contents or settings of your resources, credentials, code, files,
            environment variables or error messages.
          </li>
          <li>Turning this off stops it at once and forgets the ID.</li>
        </ul>
        {data.installationId && (
          <Box color="text-body-secondary">
            Installation ID: {data.installationId}. To have sent data deleted, give us this ID
            before you turn this off.
          </Box>
        )}
        <Link external href={`${identity.repositoryUrl}/blob/main/docs/TELEMETRY.md`}>
          Every field that is sent
        </Link>
      </SpaceBetween>
    </Container>
  );
}

function NameSetting() {
  const [name, setName] = usePreference('userName');
  const [draft, setDraft] = useState<string>();
  if (draft === undefined) {
    return (
      <SpaceBetween direction="horizontal" size="xs" alignItems="center">
        <span>{name || 'Local'}</span>
        <Button
          variant="icon"
          iconName="edit"
          ariaLabel="Edit name"
          onClick={() => setDraft(name ?? '')}
        />
      </SpaceBetween>
    );
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setName(draft.trim());
        setDraft(undefined);
      }}
    >
      <SpaceBetween direction="horizontal" size="xs" alignItems="center">
        <Input
          autoFocus
          ariaLabel="Name"
          value={draft}
          onChange={({ detail }) => setDraft(detail.value.slice(0, maxName))}
        />
        <Button variant="icon" iconName="check" ariaLabel="Save name" />
        <Button
          variant="icon"
          iconName="close"
          ariaLabel="Cancel"
          formAction="none"
          onClick={() => setDraft(undefined)}
        />
      </SpaceBetween>
    </form>
  );
}
