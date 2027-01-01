import {
  corsRules,
  lifecycleRules,
  type CorsRule,
  type LifecycleRule,
  type S3Operation,
} from '@awsome/shared';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import FormField from '@cloudscape-design/components/form-field';
import Modal from '@cloudscape-design/components/modal';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { z } from 'zod';
import { ErrorAlert } from '../../../ErrorAlert.tsx';
import { flashSuccess } from '../../../flash.tsx';
import { JsonEditor } from '../../../CodeEditor.tsx';
import { bucketKey, bucketPath, callS3, useBucket } from '../buckets.ts';
import { SettingForm } from '../SettingForm.tsx';
import { LoadSetting } from './LoadSetting.tsx';

const pretty = (value: unknown) => JSON.stringify(value, null, 2);

/** Returns the parsed list, or a message that says where the problem is. */
function parseRules<Rule>(text: string, schema: z.ZodType): Rule[] | string {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return `This is not valid JSON. ${error instanceof Error ? error.message : ''}`;
  }
  const issue = schema.safeParse(value).error?.issues[0];
  if (!issue) return value as Rule[];
  const [index, ...path] = issue.path;
  const where = typeof index === 'number' ? `Rule ${index + 1}` : 'The list';
  return `${where}${path.length ? `, ${path.join('.')}` : ''}: ${issue.message}`;
}

export const EditPolicy = () => (
  <LoadSetting operation="GetBucketPolicy">
    {(data) => <PolicyForm current={data?.Policy} />}
  </LoadSetting>
);

function PolicyForm({ current }: { current: string | undefined }) {
  const { name } = useBucket();
  const [text, setText] = useState(current ? pretty(JSON.parse(current)) : '');
  return (
    <SettingForm
      title="Edit bucket policy"
      operation="PutBucketPolicy"
      input={{ Bucket: name, Policy: text }}
      success="Successfully edited bucket policy."
      returnTo={`${bucketPath(name)}?tab=permissions`}
      secondary={current && <RemoveSetting operation="DeleteBucketPolicy" what="bucket policy" />}
    >
      {(error) => (
        <FormField
          label="Policy"
          description={
            <>
              This bucket's ARN is <Box variant="code">arn:aws:s3:::{name}</Box>. Policies that
              grant public access are refused while Block Public Access is on.
            </>
          }
          errorText={error}
          stretch
        >
          <JsonEditor initialValue={text} onChange={setText} ariaLabel="Bucket policy JSON" />
        </FormField>
      )}
    </SettingForm>
  );
}

export const EditCors = () => (
  <LoadSetting operation="GetBucketCors">
    {(data) => <CorsForm current={data?.CORSRules} />}
  </LoadSetting>
);

function CorsForm({ current }: { current: CorsRule[] | undefined }) {
  const { name } = useBucket();
  const [text, setText] = useState(current ? pretty(current) : '[]');
  const rules = parseRules<CorsRule>(text, corsRules);
  return (
    <SettingForm
      title="Edit cross-origin resource sharing (CORS)"
      operation="PutBucketCors"
      input={
        typeof rules === 'string'
          ? rules
          : { Bucket: name, CORSConfiguration: { CORSRules: rules } }
      }
      success="Successfully edited cross-origin resource sharing (CORS) configuration."
      returnTo={`${bucketPath(name)}?tab=permissions`}
      secondary={
        current && <RemoveSetting operation="DeleteBucketCors" what="CORS configuration" />
      }
    >
      {(error) => (
        <FormField
          label="CORS rules"
          description="A JSON list. Each rule needs AllowedMethods and AllowedOrigins."
          errorText={error}
          stretch
        >
          <JsonEditor initialValue={text} onChange={setText} ariaLabel="CORS rules JSON" />
        </FormField>
      )}
    </SettingForm>
  );
}

export const EditLifecycle = () => (
  <LoadSetting operation="GetBucketLifecycleConfiguration">
    {(data) => <LifecycleForm current={data?.Rules} />}
  </LoadSetting>
);

function LifecycleForm({ current }: { current: LifecycleRule[] | undefined }) {
  const { name } = useBucket();
  const [text, setText] = useState(current ? pretty(current) : '[]');
  const rules = parseRules<LifecycleRule>(text, lifecycleRules);
  return (
    <SettingForm
      title="Edit lifecycle rules"
      operation="PutBucketLifecycleConfiguration"
      input={
        typeof rules === 'string'
          ? rules
          : { Bucket: name, LifecycleConfiguration: { Rules: rules } }
      }
      success="Successfully edited lifecycle rules."
      returnTo={`${bucketPath(name)}?tab=management`}
      secondary={
        current && <RemoveSetting operation="DeleteBucketLifecycle" what="lifecycle rules" />
      }
    >
      {(error) => (
        <FormField
          label="Lifecycle rules"
          description="A JSON list with every rule of this bucket. Remove a rule here to delete it."
          errorText={error}
          stretch
        >
          <JsonEditor initialValue={text} onChange={setText} ariaLabel="Lifecycle rules JSON" />
        </FormField>
      )}
    </SettingForm>
  );
}

interface RemoveProps {
  operation: Extract<
    S3Operation,
    'DeleteBucketPolicy' | 'DeleteBucketCors' | 'DeleteBucketLifecycle'
  >;
  what: string;
}

function RemoveSetting({ operation, what }: RemoveProps) {
  const { name, region } = useBucket();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => callS3(operation, region, { Bucket: name }),
    onSuccess: async () => {
      flashSuccess(`Successfully deleted ${what}.`);
      const tab = operation === 'DeleteBucketLifecycle' ? 'management' : 'permissions';
      await navigate(`${bucketPath(name)}?tab=${tab}`);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: bucketKey(name) }),
  });
  return (
    <>
      <Button formAction="none" onClick={() => setOpen(true)}>
        Delete
      </Button>
      <Modal
        visible={open}
        onDismiss={() => setOpen(false)}
        closeAriaLabel="Close"
        header={`Delete ${what}?`}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button formAction="none" variant="link" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button
                formAction="none"
                variant="primary"
                loading={remove.isPending}
                onClick={() => remove.mutate()}
              >
                Delete {what}
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="s">
          {remove.isError && (
            <ErrorAlert header={`The ${what} could not be deleted`} error={remove.error} />
          )}
          <div>
            This removes the whole {what} from <b>{name}</b>. It cannot be undone.
          </div>
        </SpaceBetween>
      </Modal>
    </>
  );
}
