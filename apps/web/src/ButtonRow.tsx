import type { ReactNode } from 'react';

/** Spaces buttons evenly, also when they come from fragments, which SpaceBetween does not. */
export const ButtonRow = ({ children }: { children: ReactNode }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{children}</div>
);
