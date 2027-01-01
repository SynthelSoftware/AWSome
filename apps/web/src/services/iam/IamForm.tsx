import { CommandForm, type CommandFormProps } from '../../CommandForm.tsx';
import { iamRunner } from './iam.ts';

export const IamForm = (props: CommandFormProps) => <CommandForm runner={iamRunner} {...props} />;
