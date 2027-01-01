import Flashbar from '@cloudscape-design/components/flashbar';
import { useSyncExternalStore } from 'react';

let messages: { id: string; type: 'success' | 'warning'; text: string }[] = [];
const listeners = new Set<() => void>();

function update(next: typeof messages) {
  messages = next;
  listeners.forEach((listener) => listener());
}

function flash(type: 'success' | 'warning', text: string) {
  update([{ id: crypto.randomUUID(), type, text }, ...messages].slice(0, 3));
}

/** Messages stay while the user moves to another page. */
export const flashSuccess = (text: string) => flash('success', text);
export const flashWarning = (text: string) => flash('warning', text);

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
      items={current.map(({ id, type, text }) => ({
        id,
        type,
        content: text,
        dismissible: true,
        dismissLabel: 'Dismiss message',
        ariaRole: 'status',
        onDismiss: () => update(messages.filter((message) => message.id !== id)),
      }))}
    />
  );
}
