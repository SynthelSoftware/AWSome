import Flashbar from '@cloudscape-design/components/flashbar';
import { useSyncExternalStore } from 'react';

let messages: { id: string; text: string }[] = [];
const listeners = new Set<() => void>();

function update(next: typeof messages) {
  messages = next;
  listeners.forEach((listener) => listener());
}

/** Shows a success message that stays while the user moves to another page. */
export function flashSuccess(text: string) {
  update([{ id: crypto.randomUUID(), text }, ...messages].slice(0, 3));
}

export function FlashMessages() {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => messages,
  );
  return (
    <Flashbar
      items={current.map(({ id, text }) => ({
        id,
        type: 'success',
        content: text,
        dismissible: true,
        dismissLabel: 'Dismiss message',
        ariaRole: 'status',
        onDismiss: () => update(messages.filter((message) => message.id !== id)),
      }))}
    />
  );
}
