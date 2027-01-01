import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Form from '@cloudscape-design/components/form';
import Header from '@cloudscape-design/components/header';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useUnsupportedReason } from './api.ts';
import { CliCommand } from './CliCommand.tsx';
import { ErrorAlert } from './ErrorAlert.tsx';
import { flashSuccess } from './flash.tsx';

export interface FormText {
  title: string;
  description?: string;
  submitText?: string;
  success: string;
  returnTo: string;
  /** Where to go instead, when that depends on the answer, such as a new ID. */
  resultPath?: (result: unknown) => string;
  /** Where Cancel goes, when that is a different page. */
  cancelTo?: string;
  /** Extra buttons on the left, such as Delete. */
  secondary?: ReactNode;
  /** Gets the first problem once the user has tried to save. */
  children: (error: string | undefined) => ReactNode;
}

interface Props extends FormText {
  service: string;
  /** The service's name in the AWS CLI, when it differs. */
  cliService?: string;
  region: string;
  /** What saving runs, in order. */
  commands: { operation: string; input: object; service?: string }[];
  /** Why the form cannot be saved yet. */
  problem: string | undefined;
  save: () => Promise<unknown>;
  /** Queries the change makes out of date. */
  affects: QueryKey;
}

/** A page that makes one change and returns. Each service wraps it with its own validation. */
export function OperationForm(props: Props) {
  const { title, service, region, commands, problem, returnTo } = props;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const unsupported = useUnsupportedReason(commands[0]?.service ?? service, commands[0]?.operation);
  const [submitted, setSubmitted] = useState(false);
  const save = useMutation({
    mutationFn: props.save,
    onSuccess: async (result) => {
      flashSuccess(props.success);
      await navigate(props.resultPath?.(result) ?? returnTo);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: props.affects }),
  });

  return (
    <ContentLayout
      header={
        <Header variant="h1" description={props.description}>
          {title}
        </Header>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(true);
          if (!problem && !save.isPending) save.mutate();
        }}
      >
        <Form
          secondaryActions={props.secondary}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                formAction="none"
                variant="link"
                onClick={() => void navigate(props.cancelTo ?? returnTo)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={save.isPending}
                disabled={unsupported !== undefined}
                disabledReason={unsupported}
              >
                {props.submitText ?? 'Save changes'}
              </Button>
            </SpaceBetween>
          }
        >
          <SpaceBetween size="l">
            {save.isError && (
              <ErrorAlert header="The change could not be saved" error={save.error}>
                {commands.length > 1 && 'Part of the change may already have been made.'}
              </ErrorAlert>
            )}
            <Container>{props.children(submitted ? problem : undefined)}</Container>
            {!problem && (
              <CliCommand
                service={props.cliService ?? service}
                region={region}
                commands={commands}
              />
            )}
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}
