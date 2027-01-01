import { s3Inputs, type S3Input, type S3Operation } from '@awsome/shared';
import { OperationForm, type FormText } from '../../OperationForm.tsx';
import { bucketKey, callS3, useBucket } from './buckets.ts';

interface Props<Name extends S3Operation> extends FormText {
  operation: Name;
  /** A string explains why the form cannot be turned into a request yet, such as invalid JSON. */
  input: S3Input<Name> | string;
}

/** A page that changes one thing with one operation. The shared schema validates the input. */
export function SettingForm<Name extends S3Operation>({ operation, input, ...text }: Props<Name>) {
  const { name, region } = useBucket();
  const invalid = typeof input === 'string';
  return (
    <OperationForm
      {...text}
      service="s3"
      cliService="s3api"
      region={region}
      commands={[{ operation, input: invalid ? {} : input }]}
      problem={invalid ? input : s3Inputs[operation].safeParse(input).error?.issues[0]?.message}
      save={() => callS3(operation, region, input as S3Input<Name>)}
      affects={bucketKey(name)}
    />
  );
}
