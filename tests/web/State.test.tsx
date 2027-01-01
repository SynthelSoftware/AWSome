import { expect, test } from 'vitest';
import { State } from '../../apps/web/src/State.tsx';

test.each([
  ['available', 'success'],
  ['InService', 'success'],
  ['CREATE_COMPLETE', 'success'],
  ['in-use', 'success'],
  ['healthy', 'success'],
  ['unhealthy', 'error'],
  ['ROLLBACK_COMPLETE', 'error'],
  ['CREATE_FAILED', 'error'],
  ['ALARM', 'error'],
  ['creating', 'in-progress'],
  ['stopping', 'in-progress'],
  ['backing-up', 'in-progress'],
  ['UPDATE_IN_PROGRESS', 'in-progress'],
  ['Terminating', 'in-progress'],
  ['shutting-down', 'in-progress'],
  ['stopped', 'stopped'],
  ['DELETE_COMPLETE', 'stopped'],
  ['INSUFFICIENT_DATA', 'info'],
])('shows %s as %s', (state, type) => {
  const element = State({ children: state }) as React.JSX.Element & { props: { type: string } };
  expect(element.props.type).toBe(type);
});
