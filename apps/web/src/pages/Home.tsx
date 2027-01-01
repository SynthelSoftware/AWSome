import { identity } from '@awsome/shared';
import Box from '@cloudscape-design/components/box';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useConnectionStatus, useSystemConfig } from '../api.ts';
import { ConnectionIndicator } from '../Connection.tsx';
import { useRegion } from '../preferences.ts';

export function Home() {
  const config = useSystemConfig();
  const { data, isError } = useConnectionStatus();
  const [region] = useRegion();
  const connected = !isError && data?.state === 'connected' ? data : undefined;

  return (
    <ContentLayout
      header={
        <Header variant="h1" description={identity.tagline}>
          Console Home
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Emulator</Header>}>
          <KeyValuePairs
            columns={3}
            items={[
              { label: 'Connection', value: <ConnectionIndicator /> },
              { label: 'Endpoint', value: config.data?.endpoint ?? '-' },
              { label: 'Region', value: region ?? '-' },
              {
                label: 'Backend',
                value: connected ? `${connected.backend} ${connected.version}` : '-',
              },
              { label: 'Services the backend runs', value: connected?.serviceCount ?? '-' },
            ]}
          />
        </Container>
        <Container header={<Header variant="h2">Services</Header>}>
          <Box textAlign="center" color="inherit" padding="l">
            <b>No services available yet</b>
            <Box variant="p" color="inherit">
              This version only connects to the emulator. S3 is the first service planned.
            </Box>
          </Box>
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}
