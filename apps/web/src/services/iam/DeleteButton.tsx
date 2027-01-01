import { DeleteButton as Shared, type DeleteProps } from '../../DeleteButton.tsx';
import { iamRunner, planDeletion, type Target } from './iam.ts';

export const DeleteButton = (props: Omit<DeleteProps, 'targets'> & { targets: Target[] }) => (
  <Shared
    runner={iamRunner}
    plan={async (signal) =>
      (await Promise.all(props.targets.map((target) => planDeletion(target, signal)))).flat()
    }
    {...props}
  />
);
