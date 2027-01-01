import type { Ec2Outputs } from '@awsome/shared';
import FormField from '@cloudscape-design/components/form-field';
import RadioGroup from '@cloudscape-design/components/radio-group';
import { useState } from 'react';
import { command } from '../vpc/ec2.ts';
import { Stack, TextField, VpcAction } from '../vpc/parts.tsx';

/** The private key exists only in this answer, so the browser saves it at once. */
function save(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/x-pem-file' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

interface Props {
  primary?: boolean;
  onDone?: (name: string) => void;
}
export function CreateKeyPair({ primary = false, onDone }: Props) {
  const [KeyName, setName] = useState('');
  const [KeyType, setType] = useState<'rsa' | 'ed25519'>('rsa');
  const [KeyFormat, setFormat] = useState<'pem' | 'ppk'>('pem');
  return (
    <VpcAction
      primary={primary}
      button="Create key pair"
      title="Create key pair"
      commands={[command('CreateKeyPair', { KeyName, KeyType, KeyFormat })]}
      success={`Successfully created the key pair. Your browser saved ${KeyName}.${KeyFormat}.`}
      onDone={(result) => {
        save(`${KeyName}.${KeyFormat}`, (result as Ec2Outputs['CreateKeyPair']).KeyMaterial);
        setName('');
        onDone?.(KeyName);
      }}
    >
      <Stack>
        <TextField
          title="Key pair name"
          value={KeyName}
          onChange={setName}
          constraint="Up to 255 ASCII characters."
        />
        <FormField label="Key pair type">
          <RadioGroup
            value={KeyType}
            onChange={({ detail }) => setType(detail.value as 'rsa')}
            items={[
              { value: 'rsa', label: 'RSA' },
              { value: 'ed25519', label: 'ED25519', description: 'Not for Windows instances.' },
            ]}
          />
        </FormField>
        <FormField
          label="Private key file format"
          description="Your browser downloads the private key. You cannot get it again later."
        >
          <RadioGroup
            value={KeyFormat}
            onChange={({ detail }) => setFormat(detail.value as 'pem')}
            items={[
              { value: 'pem', label: '.pem', description: 'For OpenSSH.' },
              { value: 'ppk', label: '.ppk', description: 'For PuTTY.' },
            ]}
          />
        </FormField>
      </Stack>
    </VpcAction>
  );
}
