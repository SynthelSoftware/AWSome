import type { ReactNode } from 'react';
import { runCommands, type Command, type Fill, type Runner } from './commands.ts';
import { OperationForm, type FormText } from './OperationForm.tsx';

export interface CommandFormProps extends Omit<FormText, 'children'> {
  /** A string explains why the form cannot be saved yet. */
  commands: Command[] | string;
  fill?: Fill;
  /** Also gets the name of the input the problem is about, when there is one. */
  children: (error: string | undefined, field: string | undefined) => ReactNode;
}

/** A page that makes one change. The shared schemas validate it. */
export function CommandForm(props: CommandFormProps & { runner: Runner }) {
  const { runner, commands, children, fill, ...text } = props;
  const invalid = typeof commands === 'string';
  const list = invalid ? [] : commands;
  const issue = list
    // The server still checks those for other services.
    .filter(({ service }) => service === undefined)
    .map(({ operation, input }) => runner.inputs[operation]?.safeParse(input).error?.issues[0])
    .find(Boolean);
  const field = issue?.path[0];
  return (
    <OperationForm
      {...text}
      service={runner.service}
      region={runner.region}
      commands={list}
      problem={invalid ? commands : issue?.message}
      save={() => runCommands(runner, list, fill)}
      affects={runner.key}
    >
      {(error) => children(error, field === undefined ? undefined : String(field))}
    </OperationForm>
  );
}
