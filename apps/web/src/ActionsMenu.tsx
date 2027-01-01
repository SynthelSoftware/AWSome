import ButtonDropdown from '@cloudscape-design/components/button-dropdown';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';

export type Action = {
  text: string;
  disabled?: boolean;
  /** Why it cannot be chosen now. */
  disabledReason?: string | undefined;
} & ({ href: string } | { dialog: (onClose: () => void) => ReactNode });

interface MenuProps {
  actions: Action[];
  disabled?: boolean;
  label?: string;
}
/** The "Actions" menu of a list or a resource. A choice opens a page or a dialog. */
export function ActionsMenu({ actions, disabled, label = 'Actions' }: MenuProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState<string>();
  const active = actions.find(({ text }) => text === open);
  return (
    <>
      <ButtonDropdown
        disabled={disabled ?? false}
        items={actions.map((action) => ({
          id: action.text,
          text: action.text,
          disabled: action.disabled || action.disabledReason !== undefined,
          ...(action.disabledReason && { disabledReason: action.disabledReason }),
        }))}
        onItemClick={({ detail }) => {
          const action = actions.find(({ text }) => text === detail.id);
          if (action && 'href' in action) void navigate(action.href);
          else setOpen(detail.id);
        }}
      >
        {label}
      </ButtonDropdown>
      {active && 'dialog' in active && active.dialog(() => setOpen(undefined))}
    </>
  );
}
