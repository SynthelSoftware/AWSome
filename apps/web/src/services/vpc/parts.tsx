import { ec2Tags, type Ec2ResourceType, type Tag } from '@awsome/shared';
import Button from '@cloudscape-design/components/button';
import FormField from '@cloudscape-design/components/form-field';
import Input from '@cloudscape-design/components/input';
import RadioGroup from '@cloudscape-design/components/radio-group';
import Select from '@cloudscape-design/components/select';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { CommandForm, type CommandFormProps } from '../../CommandForm.tsx';
import { ConfirmAction, type ConfirmProps } from '../../ConfirmAction.tsx';
import { DeleteButton } from '../../DeleteButton.tsx';
import { PageLink } from '../../PageLink.tsx';
import { TagEditor } from '../../TagEditor.tsx';
import {
  kinds,
  label,
  pathOf,
  planDeletion,
  useResources,
  useRunner,
  whyNotDelete,
  type Kind,
  type Resource,
} from './ec2.ts';

export const VpcForm = (props: CommandFormProps) => <CommandForm runner={useRunner()} {...props} />;
export const VpcAction = (props: ConfirmProps) => <ConfirmAction runner={useRunner()} {...props} />;

export const ResourceLink = ({ kind, id }: { kind: Kind; id: string }) => (
  <PageLink href={pathOf(kind, id)}>{id}</PageLink>
);

interface DeleteResourceProps<K extends Kind> {
  kind: K;
  items: Resource<K>[];
  onDone?: () => void | Promise<void>;
  onClose?: () => void;
}
export function DeleteResource<K extends Kind>({
  kind,
  items,
  onDone,
  onClose,
}: DeleteResourceProps<K>) {
  const runner = useRunner();
  const { singular, plural } = kinds[kind];
  return (
    <DeleteButton
      runner={runner}
      singular={singular}
      plural={plural}
      targets={items.map((item) => ({ name: item.Id }))}
      plan={async (signal) =>
        (
          await Promise.all(items.map((item) => planDeletion(kind, item, runner.region, signal)))
        ).flat()
      }
      disabledReason={items.map((item) => whyNotDelete(kind, item)).find(Boolean)}
      {...(onDone && { onDone })}
      onClose={onClose}
    />
  );
}

interface PickProps {
  kind: Kind;
  value: string;
  onChange: (id: string) => void;
  title?: string;
  description?: ReactNode;
  error?: string | undefined;
  /** Only resources that this finds. */
  filter?: [name: string, value: string];
  /** Leaves out resources that cannot be chosen. */
  accept?: (item: never) => boolean;
  /** Extra text for an option. */
  detail?: (item: never) => string;
}
/** Chooses one resource of the Region. */
export function Pick({ kind, value, onChange, filter, accept, detail, ...text }: PickProps) {
  const { singular, plural } = kinds[kind];
  const query = useResources(kind, filter);
  const options = (query.data ?? [])
    .filter((item) => !accept || accept(item as never))
    .map((item) => ({
      value: item.Id,
      label: label(item),
      ...(detail && { description: detail(item as never) }),
    }));
  return (
    <FormField
      label={text.title ?? singular[0]!.toUpperCase() + singular.slice(1)}
      description={text.description}
      errorText={text.error}
    >
      <Select
        options={options}
        selectedOption={options.find((option) => option.value === value) ?? null}
        onChange={({ detail: change }) => onChange(change.selectedOption.value!)}
        placeholder={`Choose ${/^[aeiou]/i.test(singular) ? 'an' : 'a'} ${singular}`}
        filteringType="auto"
        filteringAriaLabel={`Find ${plural}`}
        statusType={query.isError ? 'error' : query.isPending ? 'loading' : 'finished'}
        loadingText={`Loading ${plural}`}
        errorText={query.error?.message}
        recoveryText="Retry"
        onLoadItems={() => query.isError && void query.refetch()}
        empty={`No ${plural}`}
      />
    </FormField>
  );
}

/** A name, which AWS stores as the tag "Name", and other tags, for a resource being created. */
export function useNameAndTags<Type extends Ec2ResourceType>(type: Type) {
  const [name, setName] = useState('');
  const [tags, setTags] = useState<Tag[]>([]);
  const all = name ? [{ Key: 'Name', Value: name }, ...tags] : tags;
  const error = ec2Tags.safeParse(all).error?.issues[0]?.message;
  return {
    input: all.length ? { TagSpecifications: [{ ResourceType: type, Tags: all }] } : {},
    nameField: (
      <FormField label="Name tag - optional" description='Stored as a tag with the key "Name".'>
        <Input value={name} onChange={({ detail }) => setName(detail.value)} />
      </FormField>
    ),
    tagsField: (submitted: boolean) => (
      <FormField label="Tags - optional" errorText={submitted && error} stretch>
        <TagEditor tags={tags} limit={name ? 49 : 50} onChange={setTags} />
      </FormField>
    ),
  };
}

interface TextProps {
  title: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  description?: ReactNode;
  constraint?: string;
  error?: string | undefined;
  number?: boolean;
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
      autoComplete={false}
      spellcheck={false}
      {...(props.number && { type: 'number' as const })}
    />
  </FormField>
);

export function LinkButton({
  href,
  primary = false,
  children,
}: {
  href: string;
  primary?: boolean;
  children: string;
}) {
  const navigate = useNavigate();
  return (
    <Button variant={primary ? 'primary' : 'normal'} onClick={() => void navigate(href)}>
      {children}
    </Button>
  );
}

export const Stack = ({ children }: { children: ReactNode }) => (
  <SpaceBetween size="l">{children}</SpaceBetween>
);

interface TenancyProps {
  value: 'default' | 'dedicated';
  onChange: (value: 'default' | 'dedicated') => void;
}
export const Tenancy = ({ value, onChange }: TenancyProps) => (
  <FormField
    label="Tenancy"
    description="Dedicated means that instances run on hardware nobody else uses."
  >
    <RadioGroup
      value={value}
      onChange={({ detail }) => onChange(detail.value as 'default')}
      items={[
        { value: 'default', label: 'Default' },
        { value: 'dedicated', label: 'Dedicated' },
      ]}
    />
  </FormField>
);
