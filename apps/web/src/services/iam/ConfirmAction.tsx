import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import Modal from '@cloudscape-design/components/modal';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { CliCommand } from '../../CliCommand.tsx';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { flashSuccess } from '../../flash.tsx';
import { iamKey, iamRegion, runIam, type IamCommand } from './iam.ts';

interface Props {
  button: string;
  disabled?: boolean;
  /** Why the button is disabled, when that is not obvious. */
  disabledReason?: string | undefined;
  primary?: boolean;
  title: string;
  children: ReactNode;
  commands: IamCommand[];
  success: string;
  onDone?: () => void | Promise<void>;
}

/** A button that shows what it is about to do, and does it after confirmation. */
export function ConfirmAction(props: Props) {
  const { button, title, commands } = props;
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const run = useMutation({
    mutationFn: () => runIam(commands),
    onSuccess: async () => {
      flashSuccess(props.success);
      setOpen(false);
      await props.onDone?.();
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: iamKey }),
  });
  const close = () => {
    if (!run.isPending) setOpen(false);
  };

  return (
    <>
      <Button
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
            <CliCommand service="iam" region={iamRegion} commands={commands} />
          </SpaceBetween>
        )}
      </Modal>
    </>
  );
}
