import { iamInputs } from '@awsome/shared';
import { OperationForm, type FormText } from '../../OperationForm.tsx';
import { iamKey, iamRegion, runIam, type IamCommand } from './iam.ts';

interface Props extends FormText {
  /** A string explains why the form cannot be saved yet. */
  commands: IamCommand[] | string;
}

/** A page that makes one IAM change. The shared schemas validate it. */
export function IamForm({ commands, ...text }: Props) {
  const list = typeof commands === 'string' ? [] : commands;
  const problem =
    typeof commands === 'string'
      ? commands
      : list
          .map(({ operation, input }) => iamInputs[operation].safeParse(input).error?.issues[0])
          .find(Boolean)?.message;
  return (
    <OperationForm
      {...text}
      service="iam"
      region={iamRegion}
      commands={list}
      problem={problem}
      save={() => runIam(list)}
      affects={iamKey}
    />
  );
}
