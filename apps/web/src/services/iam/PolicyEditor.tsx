import { policyProblems, type PolicyKind } from '@awsome/shared';
import FormField from '@cloudscape-design/components/form-field';
import { useState, type ReactNode } from 'react';
import { JsonEditor } from '../../JsonEditor.tsx';

interface Props {
  kind: PolicyKind;
  label: string;
  description?: ReactNode;
  value: string;
  /** A problem found while saving, which the live check does not cover. */
  error?: string | undefined;
  onChange: (value: string) => void;
}

/** A JSON editor that explains mistakes in the policy while it is written. */
export function PolicyEditor({ kind, label, description, value, error, onChange }: Props) {
  const [initial] = useState(value);
  // A new policy starts incomplete, which is no mistake until the user edits or saves it.
  const problems = value !== initial || error ? policyProblems(value, kind) : [];
  return (
    <FormField
      label={label}
      description={description}
      errorText={
        problems.length > 1 ? (
          <ul style={{ margin: 0, paddingInlineStart: 16 }}>
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        ) : (
          (problems[0] ?? error)
        )
      }
      constraintText="AWSome checks the form of the policy, not whether its actions and resources exist."
      stretch
    >
      <JsonEditor initialValue={value} onChange={onChange} ariaLabel={`${label} JSON`} />
    </FormField>
  );
}
