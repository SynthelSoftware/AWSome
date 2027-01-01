import { identity } from '@awsome/shared';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import FormField from '@cloudscape-design/components/form-field';
import Header from '@cloudscape-design/components/header';
import Input from '@cloudscape-design/components/input';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import RadioGroup from '@cloudscape-design/components/radio-group';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useState } from 'react';
import { useSystemConfig } from '../api.ts';
import { maxName, usePreference, useTheme, type Theme } from '../preferences.ts';

export function Settings() {
  const { theme, setTheme } = useTheme();
  const config = useSystemConfig();

  return (
    <ContentLayout header={<Header variant="h1">Settings</Header>}>
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Appearance</Header>}>
          <FormField label="Theme" description="Saved in this browser.">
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
