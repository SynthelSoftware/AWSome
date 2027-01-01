import Alert from '@cloudscape-design/components/alert';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import Modal from '@cloudscape-design/components/modal';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { CliCommand } from './CliCommand.tsx';
import { ConfirmText } from './ConfirmText.tsx';
import { ErrorAlert } from './ErrorAlert.tsx';
import { flashSuccess } from './flash.tsx';
import { Load } from './Load.tsx';
import { runCommands, type Runner, type Step } from './commands.ts';

export interface DeleteProps {
  targets: { name: string }[];
  /** Such as "user" and "users". */
  singular: string;
  plural: string;
  disabledReason?: string | undefined;
  onDone?: () => void | Promise<void>;
  /** Given by a menu: there is no button, and the dialog is open from the start. */
  onClose?: (() => void) | undefined;
}

interface PlanProps {
  runner: Runner;
  /** Finds every step the deletion takes. */
  plan: (signal: AbortSignal) => Promise<Step[]>;
}

export function DeleteButton(props: DeleteProps & PlanProps) {
  const { runner, targets, singular, plural, disabledReason, onDone, onClose } = props;
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(onClose !== undefined);
  const hide = () => {
    setOpen(false);
    onClose?.();
  };
  const [typed, setTyped] = useState('');
  const what = targets.length === 1 ? `${singular} "${targets[0]!.name}"` : plural;
  const plan = useQuery({
    queryKey: [...runner.key, 'deletion', targets],
    queryFn: ({ signal }) => props.plan(signal),
    enabled: open && targets.length > 0,
    // What is in the way may have changed since the dialog was last open.
    gcTime: 0,
  });
  const remove = useMutation({
    mutationFn: (steps: Step[]) => runCommands(runner, steps),
    onSuccess: async () => {
      flashSuccess(
        `Successfully deleted ${targets.length > 1 ? `${targets.length} ` : ''}${what}.`,
      );
      hide();
      await onDone?.();
    },
    // After a failure this also makes a new plan, without the steps that worked.
    onSettled: () => queryClient.invalidateQueries({ queryKey: runner.key }),
  });
  const close = () => {
    if (!remove.isPending) hide();
  };
  const expected = targets.length === 1 ? targets[0]!.name : 'delete';
  const ready = typed === expected && plan.isSuccess && !plan.isFetching;

  return (
    <>
      {!onClose && (
        <Button
          disabled={targets.length === 0 || disabledReason !== undefined}
          disabledReason={disabledReason}
          onClick={() => {
            setTyped('');
            remove.reset();
            setOpen(true);
          }}
        >
          Delete
        </Button>
      )}
      <Modal
        visible={open}
        onDismiss={close}
        closeAriaLabel="Close"
        header={`Delete ${what}?`}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" disabled={remove.isPending} onClick={close}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={!ready}
                loading={remove.isPending}
                onClick={() => plan.data && remove.mutate(plan.data)}
              >
                Delete {targets.length === 1 ? singular : plural}
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        {open && (
          <SpaceBetween size="m">
            {remove.isError && (
              <ErrorAlert header="Not everything was deleted" error={remove.error}>
                The steps below are what is left to do.
              </ErrorAlert>
            )}
            <Load query={plan} what="related resources">
              {(steps) => (
                <SpaceBetween size="m">
                  <Alert type="warning">
                    This cannot be undone. These steps run in order:
                    <ul style={{ maxHeight: 240, overflow: 'auto' }} tabIndex={0}>
                      {steps.map(({ text }) => (
                        <li key={text}>{text}</li>
                      ))}
                    </ul>
                  </Alert>
                  <ConfirmText
                    prompt="To confirm deletion, enter"
                    expected={expected}
                    value={typed}
                    disabled={remove.isPending}
                    onChange={setTyped}
                  />
                  <CliCommand service={runner.service} region={runner.region} commands={steps} />
                </SpaceBetween>
              )}
            </Load>
          </SpaceBetween>
        )}
      </Modal>
    </>
  );
}
