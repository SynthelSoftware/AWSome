import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import Modal from '@cloudscape-design/components/modal';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { CliCommand } from './CliCommand.tsx';
import { ErrorAlert } from './ErrorAlert.tsx';
import { flashSuccess } from './flash.tsx';
import { runCommands, type Command, type Runner } from './commands.ts';

export interface ConfirmProps {
  button: string;
  disabled?: boolean;
  /** Why the button is disabled, when that is not obvious. */
  disabledReason?: string | undefined;
  primary?: boolean;
  title: string;
  children: ReactNode;
  commands: Command[];
  success: string;
  /** Gets the answer to the last command. */
  onDone?: (result: unknown) => void | Promise<void>;
  /** Given by a menu: there is no button, and the dialog is open from the start. */
  onClose?: (() => void) | undefined;
}

/** A button that shows what it is about to do, and does it after confirmation. */
export function ConfirmAction({ runner, ...props }: ConfirmProps & { runner: Runner }) {
  const { button, title, commands, onClose } = props;
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(onClose !== undefined);
  const hide = () => {
    setOpen(false);
    onClose?.();
  };
  const run = useMutation({
    mutationFn: () => runCommands(runner, commands),
    onSuccess: async (result) => {
      flashSuccess(props.success);
      hide();
      await props.onDone?.(result);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: runner.key }),
  });
  const close = () => {
    if (!run.isPending) hide();
  };

  return (
    <>
      {!onClose && (
        <Button
          formAction="none"
          variant={props.primary ? 'primary' : 'normal'}
          disabled={props.disabled ?? false}
          disabledReason={props.disabledReason}
          onClick={() => {
            run.reset();
            setOpen(true);
          }}
        >
          {button}
        </Button>
      )}
      <Modal
        visible={open}
        onDismiss={close}
        closeAriaLabel="Close"
        header={title}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" disabled={run.isPending} onClick={close}>
                Cancel
              </Button>
              <Button variant="primary" loading={run.isPending} onClick={() => run.mutate()}>
                {button}
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        {open && (
          <SpaceBetween size="s">
            {run.isError && (
              <ErrorAlert header="The change could not be made" error={run.error}>
                {commands.length > 1 && 'Part of the change may already have been made.'}
              </ErrorAlert>
            )}
            <div>{props.children}</div>
            <CliCommand service={runner.service} region={runner.region} commands={commands} />
          </SpaceBetween>
        )}
      </Modal>
    </>
  );
}
