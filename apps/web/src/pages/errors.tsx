import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import { useEffect } from 'react';
import { useNavigate, useRouteError } from 'react-router';

export function NotFound() {
  const navigate = useNavigate();
  return (
    <ContentLayout header={<Header variant="h1">Page not found</Header>}>
      <Box padding={{ bottom: 's' }}>There is no page at this address.</Box>
      <Button onClick={() => void navigate('/')}>Go to Console Home</Button>
    </ContentLayout>
  );
}

/** A part of the app did not arrive: a short network change, or files replaced by an update. */
const lostFile = /dynamically imported module|importing a module script|unable to preload/i;
const reloadedAt = 'reloadedAt';

/** Reloads by itself when a file got lost, but not again and again. Nothing is open yet to lose. */
function useReloadOnce(error: unknown) {
  useEffect(() => {
    if (!(error instanceof Error && lostFile.test(error.message))) return;
    if (Date.now() - Number(sessionStorage.getItem(reloadedAt)) < 30_000) return;
    sessionStorage.setItem(reloadedAt, String(Date.now()));
    location.reload();
  }, [error]);
}

export function PageError() {
  useReloadOnce(useRouteError());
  return (
    <ContentLayout header={<Header variant="h1">This page could not be shown</Header>}>
      <Box padding={{ bottom: 's' }}>Reload to try again. Your saved settings are kept.</Box>
      <Button onClick={() => window.location.reload()}>Reload</Button>
    </ContentLayout>
  );
}
