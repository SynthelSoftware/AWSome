import { ConfirmAction as Shared, type ConfirmProps } from '../../ConfirmAction.tsx';
import { iamRunner } from './iam.ts';

export const ConfirmAction = (props: ConfirmProps) => <Shared runner={iamRunner} {...props} />;
