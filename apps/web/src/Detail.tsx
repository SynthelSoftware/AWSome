import type { Tag } from '@awsome/shared';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard';
import Header from '@cloudscape-design/components/header';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Tabs, { type TabsProps } from '@cloudscape-design/components/tabs';
import type { ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ButtonRow } from './ButtonRow.tsx';

interface LayoutProps {
  title: string;
  arn: string | undefined;
  actions: ReactNode;
  summary: { label: string; value: ReactNode }[];
  tabs: TabsProps.Tab[];
  /** In the panel below a list: no heading or actions, and the summary is the first tab. */
  embedded?: boolean;
}

/** What every detail page has: actions, a summary with the ARN, and tabs kept in the address. */
export function Detail({ title, arn, actions, summary, tabs: own, embedded }: LayoutProps) {
  const [params, setParams] = useSearchParams();
  const details = (
    <Container header={<Header variant="h2">{embedded ? 'Details' : 'Summary'}</Header>}>
      <KeyValuePairs
        columns={3}
        items={[
          ...(arn
            ? [
                {
                  label: 'ARN',
                  value: (
                    <CopyToClipboard
                      variant="inline"
                      textToCopy={arn}
                      textToDisplay={arn}
                      copyButtonAriaLabel="Copy ARN"
                      copySuccessText="ARN copied"
                      copyErrorText="The ARN could not be copied"
                    />
                  ),
                },
              ]
            : []),
          ...summary,
        ]}
      />
    </Container>
  );
  const tabs = embedded ? [{ id: 'details', label: 'Details', content: details }, ...own] : own;
  const active = tabs.find(({ id }) => id === params.get('tab')) ?? tabs[0]!;
  const list = (
    <Tabs
      ariaLabel={`Details of ${title}`}
      i18nStrings={{ scrollLeftAriaLabel: 'Scroll left', scrollRightAriaLabel: 'Scroll right' }}
      tabs={tabs}
      activeTabId={active.id}
      onChange={({ detail }) => setParams({ tab: detail.activeTabId })}
    />
  );
  if (embedded) return list;
  return (
    <ContentLayout
      header={
        <Header variant="h1" actions={<ButtonRow>{actions}</ButtonRow>}>
          {title}
        </Header>
      }
    >
      <SpaceBetween size="l">
        {details}
        {list}
      </SpaceBetween>
    </ContentLayout>
  );
}

export function EditButton({ href, children }: { href: string; children: ReactNode }) {
  const navigate = useNavigate();
  return <Button onClick={() => void navigate(href)}>{children}</Button>;
}

export const tagsTab = (tags: Tag[] | undefined, path: string): TabsProps.Tab => ({
  id: 'tags',
  label: 'Tags',
  content: (
    <Container
      header={
        <Header
          variant="h2"
          counter={`(${tags?.length ?? 0})`}
          actions={<EditButton href={`${path}/tags`}>Edit tags</EditButton>}
        >
          Tags
        </Header>
      }
    >
      {tags?.length ? (
        <KeyValuePairs
          columns={3}
          items={tags.map(({ Key, Value }) => ({ label: Key, value: Value || '-' }))}
        />
      ) : (
        'No tags.'
      )}
    </Container>
  ),
});
