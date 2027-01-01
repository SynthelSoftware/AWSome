import StatusIndicator, {
  type StatusIndicatorProps,
} from '@cloudscape-design/components/status-indicator';

const groups: [StatusIndicatorProps.Type, RegExp][] = [
  // Before the others, because these also end in words such as "complete".
  ['error', /rollback_complete|fail|error|unhealthy|blackhole|^alarm$|dead_letter/],
  [
    'in-progress',
    /(creat|terminat|stopp|start|delet|updat|provision|modify|reboot|back|drain)\w*ing(-\w+)?$|ing-up$|shutting-down|in.progress|pending|initial|^(configuring|resetting-)/,
  ],
  ['stopped', /^(stopped|terminated|deleted|inactive|disabled|delete_complete|unused)$/],
  [
    'success',
    /^(available|running|in-use|completed?|ok|active|healthy|inservice|successful|enabled|confirmed|deployed|\w+_complete)$/,
  ],
];
/** A state as AWS names it, with the symbol it deserves. `as` is the state when the text differs. */
export function State({ children, as = children }: { children: string; as?: string }) {
  const type = groups.find(([, pattern]) => pattern.test(as.toLowerCase()))?.[0] ?? 'info';
  return (
    <StatusIndicator type={type}>
      {children.charAt(0).toUpperCase() + children.slice(1)}
    </StatusIndicator>
  );
}
