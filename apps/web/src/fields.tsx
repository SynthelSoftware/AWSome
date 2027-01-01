import type { Tag } from '@awsome/shared';
import Button from '@cloudscape-design/components/button';
import Checkbox from '@cloudscape-design/components/checkbox';
import FormField from '@cloudscape-design/components/form-field';
import Input from '@cloudscape-design/components/input';
import Multiselect from '@cloudscape-design/components/multiselect';
import Select from '@cloudscape-design/components/select';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { TagEditor } from './TagEditor.tsx';

export interface FieldText {
  title: string;
  description?: ReactNode;
  constraint?: ReactNode;
  error?: string | undefined;
}
interface TextProps extends FieldText {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  number?: boolean;
  password?: boolean;
}
export const TextField = (props: TextProps) => (
  <FormField
    label={props.title}
    description={props.description}
    constraintText={props.constraint}
    errorText={props.error}
  >
    <Input
      value={props.value}
      onChange={({ detail }) => props.onChange(detail.value.trimStart())}
      placeholder={props.placeholder ?? ''}
      autoComplete={props.password ? 'new-password' : false}
      spellcheck={false}
      {...(props.number && { type: 'number' as const })}
      {...(props.password && { type: 'password' as const })}
    />
  </FormField>
);

export interface Option {
  value: string;
  label?: string;
  description?: string;
}
/** What a select needs to know of the query its options come from. */
interface Source {
  isPending: boolean;
  error: Error | null;
}
interface ChoiceProps extends FieldText {
  options: Option[];
  query?: Source;
  empty?: string;
  placeholder?: string;
}
const source = ({ query, error, title, empty, placeholder }: ChoiceProps) => ({
  errorText: error ?? query?.error?.message,
  select: {
    statusType: query?.isPending ? ('loading' as const) : ('finished' as const),
    loadingText: 'Loading',
    filteringType: 'auto' as const,
    filteringAriaLabel: `Find ${title.toLowerCase()}`,
    empty: empty ?? 'Nothing to choose from',
    placeholder: placeholder ?? 'Choose',
  },
});

export function SelectField<Value extends string>(
  props: ChoiceProps & { value: Value | ''; onChange: (value: Value) => void },
) {
  const { options, value, onChange } = props;
  const { select, errorText } = source(props);
  // Short fixed lists need no search field.
  const { filteringType, filteringAriaLabel, ...rest } = select;
  return (
    <FormField
      label={props.title}
      description={props.description}
      constraintText={props.constraint}
      errorText={errorText}
    >
      <Select
        {...rest}
        {...((props.query || options.length > 10) && { filteringType, filteringAriaLabel })}
        options={options}
        selectedOption={options.find((option) => option.value === value) ?? null}
        onChange={({ detail }) => onChange(detail.selectedOption.value as Value)}
      />
    </FormField>
  );
}

export function MultiField(
  props: ChoiceProps & { value: string[]; onChange: (value: string[]) => void },
) {
  const { options, value, onChange } = props;
  const { select, errorText } = source(props);
  return (
    <FormField
      label={props.title}
      description={props.description}
      constraintText={props.constraint}
      errorText={errorText}
    >
      <Multiselect
        {...select}
        options={options}
        selectedOptions={options.filter((option) => value.includes(option.value))}
        onChange={({ detail }) => onChange(detail.selectedOptions.map((option) => option.value!))}
        deselectAriaLabel={(option) => `Remove ${option.label ?? option.value}`}
      />
    </FormField>
  );
}

interface CheckProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  description?: string;
  children: ReactNode;
}
export const Check = ({ checked, onChange, description, children }: CheckProps) => (
  <Checkbox
    checked={checked}
    onChange={({ detail }) => onChange(detail.checked)}
    description={description}
  >
    {children}
  </Checkbox>
);

interface LinkButtonProps {
  href: string;
  primary?: boolean;
  children: string;
}
export function LinkButton({ href, primary = false, children }: LinkButtonProps) {
  const navigate = useNavigate();
  return (
    <Button
      formAction="none"
      variant={primary ? 'primary' : 'normal'}
      onClick={() => void navigate(href)}
    >
      {children}
    </Button>
  );
}

/** Like a vertical SpaceBetween, which leaves no space between the fields of a fragment. */
export const Stack = ({ children }: { children: ReactNode }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>{children}</div>
);

/** The tags of something being created. */
export function useTags(limit = 50) {
  const [tags, setTags] = useState<Tag[]>([]);
  return {
    tags,
    field: (error?: string) => (
      <FormField label="Tags - optional" errorText={error} stretch>
        <TagEditor tags={tags} limit={limit} onChange={setTags} />
      </FormField>
    ),
  };
}

/** A number typed in a field. An empty one fails validation instead of becoming 0. */
export const toNumber = (text: string) => (text.trim() ? Number(text) : Number.NaN);
