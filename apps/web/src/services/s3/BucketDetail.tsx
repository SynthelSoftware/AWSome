import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import Tabs from '@cloudscape-design/components/tabs';
import { useSearchParams } from 'react-router';
import { useBucket } from './buckets.ts';
import { ObjectsTab } from './ObjectsTab.tsx';
import { ManagementTab, PermissionsTab, PropertiesTab } from './SettingTabs.tsx';

const tabs = [
  { id: 'objects', label: 'Objects', content: <ObjectsTab /> },
  { id: 'properties', label: 'Properties', content: <PropertiesTab /> },
  { id: 'permissions', label: 'Permissions', content: <PermissionsTab /> },
  { id: 'management', label: 'Management', content: <ManagementTab /> },
];

export function BucketDetail() {
  const { name } = useBucket();
  const [params, setParams] = useSearchParams();
  const active = tabs.find(({ id }) => id === params.get('tab')) ?? tabs[0]!;
  return (
    <ContentLayout header={<Header variant="h1">{name}</Header>}>
      <Tabs
        ariaLabel="Bucket details"
        tabs={tabs}
        activeTabId={active.id}
        onChange={({ detail }) => setParams({ tab: detail.activeTabId })}
      />
    </ContentLayout>
  );
}
