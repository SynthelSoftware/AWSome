import { cliCommand, type Shell } from '@awsome/shared';
import Box from '@cloudscape-design/components/box';
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard';
import ExpandableSection from '@cloudscape-design/components/expandable-section';
import SegmentedControl from '@cloudscape-design/components/segmented-control';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useSystemConfig } from './api.ts';
import { usePreference } from './preferences.ts';

interface Props {
  service: string;
  region: string;
  /** In the order they run. */
  commands: { operation: string; input: object; service?: string; secrets?: string[] }[];
}

export function CliCommand({ service, region, commands }: Props) {
  const config = useSystemConfig();
  const [stored, setShell] = usePreference('shell');
  const shell: Shell = stored === 'powershell' ? 'powershell' : 'bash';
  if (!config.data) return null;
  const { endpoint } = config.data;
  const command = commands
    .map((call) => cliCommand({ service, ...call, region, endpoint }, shell))
    .join('\n\n');

  return (
    <ExpandableSection headerText={commands.length > 1 ? 'View CLI commands' : 'View CLI command'}>
      <SpaceBetween size="xs">
        <SpaceBetween direction="horizontal" size="xs">
          <SegmentedControl
            label="Shell"
            selectedId={shell}
            onChange={({ detail }) => setShell(detail.selectedId)}
            options={[
              { id: 'bash', text: 'Bash' },
              { id: 'powershell', text: 'PowerShell 7.3+' },
            ]}
          />
          <CopyToClipboard
            copyButtonText="Copy"
            copySuccessText="Command copied"
            copyErrorText="The command could not be copied"
            textToCopy={command}
          />
        </SpaceBetween>
        <Box variant="code">
          <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{command}</span>
        </Box>
        <Box variant="small">
          Use the emulator's test credentials with the AWS CLI, never real ones.
        </Box>
      </SpaceBetween>
    </ExpandableSection>
  );
}
