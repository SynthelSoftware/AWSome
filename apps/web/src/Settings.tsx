import Container from '@cloudscape-design/components/container';
import Header from '@cloudscape-design/components/header';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import type { ReactNode } from 'react';
import { EditButton } from './Detail.tsx';

interface Props {
  title: string;
  items: { label: string; value: ReactNode }[];
  /** The page where they can be changed. */
  edit?: string;
  actions?: ReactNode;
  children?: ReactNode;
}
/** A box with values in a tab, and a button to change them. */
export const Settings = ({ title, items, edit, actions, children }: Props) => (
  <Container
    header={
      <Header variant="h2" actions={actions ?? (edit && <EditButton href={edit}>Edit</EditButton>)}>
        {title}
      </Header>
    }
  >
    {items.length > 0 ? <KeyValuePairs columns={3} items={items} /> : !children && 'None.'}
    {children}
  </Container>
);
