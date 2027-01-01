import Box from '@cloudscape-design/components/box';
import FormField from '@cloudscape-design/components/form-field';
import Input from '@cloudscape-design/components/input';

interface Props {
  /** What the user must type. */
  expected: string;
  prompt: string;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}

export function ConfirmText({ expected, prompt, value, disabled = false, onChange }: Props) {
  return (
    <FormField
      label={
        <>
          {prompt} <Box variant="code">{expected}</Box>
        </>
      }
    >
      <Input
        value={value}
        disabled={disabled}
        onChange={({ detail }) => onChange(detail.value)}
        autoComplete={false}
        spellcheck={false}
      />
    </FormField>
  );
}
