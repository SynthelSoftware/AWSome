import type { Tag } from '@awsome/shared';
import AttributeEditor from '@cloudscape-design/components/attribute-editor';
import Input from '@cloudscape-design/components/input';

interface Props {
  tags: Tag[];
  limit: number;
  onChange: (tags: Tag[]) => void;
}

export function TagEditor({ tags, limit, onChange }: Props) {
  const edit = (index: number, change: Partial<Tag>) =>
    onChange(tags.map((tag, other) => (other === index ? { ...tag, ...change } : tag)));
  const field = (name: keyof Tag, optional: boolean) => ({
    label: optional ? `${name} (optional)` : name,
    control: (tag: Tag, index: number) => (
      <Input
        value={tag[name]}
        ariaLabel={`${name} of tag ${index + 1}`}
        onChange={({ detail }) => edit(index, { [name]: detail.value })}
      />
    ),
  });

  return (
    <AttributeEditor
      items={tags}
      definition={[field('Key', false), field('Value', true)]}
      addButtonText="Add tag"
      removeButtonText="Remove"
      removeButtonAriaLabel={({ Key }) => `Remove tag ${Key}`}
      empty="No tags."
      disableAddButton={tags.length >= limit}
      additionalInfo={`You can add up to ${limit} tags.`}
      onAddButtonClick={() => onChange([...tags, { Key: '', Value: '' }])}
      onRemoveButtonClick={({ detail }) =>
        onChange(tags.filter((_, index) => index !== detail.itemIndex))
      }
    />
  );
}
