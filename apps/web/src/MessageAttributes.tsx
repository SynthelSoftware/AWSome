import AttributeEditor from '@cloudscape-design/components/attribute-editor';
import FormField from '@cloudscape-design/components/form-field';
import Input from '@cloudscape-design/components/input';
import Select from '@cloudscape-design/components/select';
import { useState } from 'react';

interface Row {
  name: string;
  type: 'String' | 'Number';
  value: string;
}
const types = ['String', 'Number'].map((value) => ({ value }));

/** The attributes of an SQS or SNS message. */
export function useMessageAttributes() {
  const [rows, setRows] = useState<Row[]>([]);
  const edit = (index: number, change: Partial<Row>) =>
    setRows(rows.map((row, other) => (other === index ? { ...row, ...change } : row)));
  const text = (key: 'name' | 'value', label: string) => ({
    label,
    control: (row: Row, index: number) => (
      <Input
        value={row[key]}
        ariaLabel={`Attribute ${key} ${index + 1}`}
        onChange={({ detail }) => edit(index, { [key]: detail.value })}
      />
    ),
  });
  return {
    attributes: Object.fromEntries(
      rows.map(({ name, type, value }) => [name, { DataType: type, StringValue: value }]),
    ),
    repeated: new Set(rows.map(({ name }) => name)).size < rows.length,
    field: (error?: string) => (
      <FormField label="Message attributes - optional" errorText={error} stretch>
        <AttributeEditor
          items={rows}
          addButtonText="Add new attribute"
          removeButtonText="Remove"
          empty="No attributes."
          onAddButtonClick={() => setRows([...rows, { name: '', type: 'String', value: '' }])}
          onRemoveButtonClick={({ detail }) =>
            setRows(rows.filter((_, index) => index !== detail.itemIndex))
          }
          definition={[
            text('name', 'Name'),
            {
              label: 'Type',
              control: (row, index) => (
                <Select
                  options={types}
                  selectedOption={{ value: row.type }}
                  ariaLabel={`Attribute type ${index + 1}`}
                  onChange={({ detail }) =>
                    edit(index, { type: detail.selectedOption.value as Row['type'] })
                  }
                />
              ),
            },
            text('value', 'Value'),
          ]}
        />
      </FormField>
    ),
  };
}
