import SplitPanel from '@cloudscape-design/components/split-panel';
import { createContext, useContext, useEffect, type ReactNode } from 'react';

export interface Panel {
  title: string;
  content: ReactNode;
}
/** The shell shows what a page puts here below the page. */
export const PanelContext = createContext<(panel: Panel | undefined) => void>(() => undefined);

/** Shows details of the one selected row. The key says when it became a different row. */
export function usePanel(key: string | undefined, panel: () => Panel) {
  const show = useContext(PanelContext);
  useEffect(() => {
    show(key === undefined ? undefined : panel());
    return () => show(undefined);
    // The content loads its own data, so only another row needs a new panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, show]);
}

export const DetailsPanel = ({ title, content }: Panel) => (
  <SplitPanel
    header={title}
    hidePreferencesButton
    i18nStrings={{
      openButtonAriaLabel: 'Open details',
      closeButtonAriaLabel: 'Close details',
      resizeHandleAriaLabel: 'Resize details',
    }}
  >
    {content}
  </SplitPanel>
);
