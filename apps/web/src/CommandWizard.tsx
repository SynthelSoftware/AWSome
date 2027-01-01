import Container from '@cloudscape-design/components/container';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Wizard from '@cloudscape-design/components/wizard';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { CliCommand } from './CliCommand.tsx';
import { runCommands, type Command, type Runner } from './commands.ts';
import { ErrorAlert } from './ErrorAlert.tsx';
import { flashSuccess } from './flash.tsx';

export interface WizardStep {
  title: string;
  description?: string;
  optional?: boolean;
  /** Why the user cannot go on yet. */
  problem?: string | undefined;
  /** Gets the problem once the user has tried to go on. */
  content: (error: string | undefined) => ReactNode;
  /** The content brings its own containers, such as a table. */
  bare?: boolean;
}
interface Props {
  runner: Runner;
  steps: WizardStep[];
  submitText: string;
  commands: Command[];
  success: string;
  returnTo: string;
  cancelTo: string;
}

/** Creates something in steps. Nothing is sent before the last one. */
export function CommandWizard(props: Props) {
  const { runner, steps, commands, submitText } = props;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [active, setActive] = useState(0);
  const [tried, setTried] = useState<number>();
  // After a failure, trying again must not repeat what already worked.
  const [done, setDone] = useState<string[]>([]);
  const save = useMutation({
    mutationFn: async () => {
      for (const command of commands) {
        const key = JSON.stringify(command);
        if (done.includes(key)) continue;
        await runCommands(runner, [command]);
        setDone((before) => [...before, key]);
      }
    },
    onSuccess: async () => {
      flashSuccess(props.success);
      await navigate(props.returnTo);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: runner.key }),
  });
  const firstProblem = steps.findIndex(({ problem }) => problem);

  return (
    <Wizard
      i18nStrings={{
        stepNumberLabel: (number) => `Step ${number}`,
        collapsedStepsLabel: (number, count) => `Step ${number} of ${count}`,
        skipToButtonLabel: ({ title }) => `Skip to ${title}`,
        navigationAriaLabel: 'Steps',
        cancelButton: 'Cancel',
        previousButton: 'Previous',
        nextButton: 'Next',
        optional: 'optional',
      }}
      submitButtonText={submitText}
      isLoadingNextStep={save.isPending}
      activeStepIndex={active}
      onCancel={() => void navigate(props.cancelTo)}
      onNavigate={({ detail }) => {
        // Going back is always allowed, going on only past steps without a problem.
        const blocked =
          firstProblem >= 0 && detail.requestedStepIndex > firstProblem ? firstProblem : undefined;
        setTried(blocked);
        setActive(blocked ?? detail.requestedStepIndex);
      }}
      onSubmit={() => {
        if (firstProblem >= 0) {
          setTried(firstProblem);
          setActive(firstProblem);
        } else if (!save.isPending) save.mutate();
      }}
      steps={steps.map((step, index) => {
        const content = step.content(tried === index ? step.problem : undefined);
        return {
          title: step.title,
          ...(step.description && { description: step.description }),
          isOptional: step.optional ?? false,
          content: (
            <SpaceBetween size="l">
              {save.isError && index === steps.length - 1 && (
                <ErrorAlert header="Not everything could be created" error={save.error}>
                  {done.length > 0 && 'Trying again continues where it stopped.'}
                </ErrorAlert>
              )}
              {step.bare ? content : <Container>{content}</Container>}
              {index === steps.length - 1 && firstProblem < 0 && (
                <CliCommand service={runner.service} region={runner.region} commands={commands} />
              )}
            </SpaceBetween>
          ),
        };
      })}
    />
  );
}
