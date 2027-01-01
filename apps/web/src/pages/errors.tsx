import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import { useNavigate } from 'react-router';

export function NotFound() {
  const navigate = useNavigate();
  return (
    <ContentLayout header={<Header variant="h1">Page not found</Header>}>
      <Box padding={{ bottom: 's' }}>There is no page at this address.</Box>
      <Button onClick={() => void navigate('/')}>Go to Console Home</Button>
    </ContentLayout>
  );
}

export function PageError() {
  return (
    <ContentLayout header={<Header variant="h1">This page could not be shown</Header>}>
      <Box padding={{ bottom: 's' }}>Reload to try again. Your saved settings are kept.</Box>
      <Button onClick={() => window.location.reload()}>Reload</Button>
    </ContentLayout>
  );
}
