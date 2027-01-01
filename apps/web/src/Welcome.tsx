import { identity } from '@awsome/shared';
import Button from '@cloudscape-design/components/button';
import FormField from '@cloudscape-design/components/form-field';
import Input from '@cloudscape-design/components/input';
import Modal from '@cloudscape-design/components/modal';
import { useState } from 'react';
import { maxName } from './preferences.ts';

/** Asks for a name on the first visit. Closing it also counts as an answer. */
export function Welcome({ onDone }: { onDone: (name: string) => void }) {
  const [name, setName] = useState('');
  return (
    <Modal
      visible
      header={`Welcome to ${identity.displayName}`}
      closeAriaLabel="Skip"
      onDismiss={() => onDone('')}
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
          onDone(name.trim());
        }}
      >
        <FormField label="What is your name?">
          <Input
            autoFocus
            value={name}
            onChange={({ detail }) => setName(detail.value.slice(0, maxName))}
          />
        </FormField>
      </form>
    </Modal>
  );
}
