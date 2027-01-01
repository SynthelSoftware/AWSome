import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import ColumnLayout from '@cloudscape-design/components/column-layout';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import Link from '@cloudscape-design/components/link';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useNavigate } from 'react-router';
import { useConnectionStatus, useSystemConfig } from '../api.ts';
import { ConnectionIndicator } from '../Connection.tsx';
import { useFavorites, useRecentServices, useRegion } from '../preferences.ts';
import { services } from '../services/index.ts';

/** The darker edge keeps it visible on white. */
const yellowStar = (
  <svg viewBox="0 0 16 16" focusable="false" aria-hidden="true">
    <path
      d="m8 1.5 2 4.3 4.7.6-3.5 3.2.9 4.7L8 12l-4.1 2.3.9-4.7L1.3 6.4 6 5.8z"
      style={{ fill: '#ffc61a', stroke: '#b07d00', strokeWidth: 1, strokeLinejoin: 'round' }}
    />
  </svg>
);

export function Home() {
  const config = useSystemConfig();
  const { data, isError } = useConnectionStatus();
  const [region] = useRegion();
  const [favorites, toggleFavorite] = useFavorites();
  const [recent] = useRecentServices();
  const connected = !isError && data?.state === 'connected' ? data : undefined;

  return (
    <ContentLayout header={<Header variant="h1">Console Home</Header>}>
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
        <ColumnLayout columns={2}>
          <Container header={<Header variant="h2">Recently visited</Header>}>
            <ServiceLinks ids={recent} empty="Services you open will appear here." />
          </Container>
          <Container header={<Header variant="h2">Favorites</Header>}>
            <ServiceLinks ids={favorites} empty="Use the star next to a service to add it here." />
          </Container>
        </ColumnLayout>
        <Container header={<Header variant="h2">All services</Header>}>
          <SpaceBetween size="s">
            {services.map(({ id, name, description }) => {
              const favorite = favorites.includes(id);
              return (
                <SpaceBetween key={id} direction="horizontal" size="xs" alignItems="center">
                  <Button
                    variant="icon"
                    {...(favorite ? { iconSvg: yellowStar } : { iconName: 'star' as const })}
                    ariaLabel={
                      favorite ? `Remove ${name} from favorites` : `Add ${name} to favorites`
                    }
                    onClick={() => toggleFavorite(id)}
                  />
                  <ServiceLinks ids={[id]} empty="" />
                  <Box color="text-body-secondary">{description}</Box>
                </SpaceBetween>
              );
            })}
          </SpaceBetween>
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

function ServiceLinks({ ids, empty }: { ids: string[]; empty: string }) {
  const navigate = useNavigate();
  const known = ids.flatMap((id) => services.filter((service) => service.id === id));
  if (!known.length) return <Box color="text-body-secondary">{empty}</Box>;
  return (
    <SpaceBetween size="xs">
      {known.map(({ id, name, navigation: [start] }) => (
        <Link
          key={id}
          href={start.href}
          onFollow={(event) => {
            event.preventDefault();
            void navigate(start.href);
          }}
        >
          {name}
        </Link>
      ))}
    </SpaceBetween>
  );
}
