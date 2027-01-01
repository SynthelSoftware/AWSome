import { s3Inputs, type S3Input, type S3Operation } from '@awsome/shared';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Form from '@cloudscape-design/components/form';
import Header from '@cloudscape-design/components/header';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useUnsupportedReason } from '../../api.ts';
import { CliCommand } from '../../CliCommand.tsx';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { flashSuccess } from '../../flash.tsx';
import { bucketKey, callS3, useBucket } from './buckets.ts';

interface Props<Name extends S3Operation> {
  title: string;
  description?: string;
  operation: Name;
  /** A string explains why the form cannot be turned into a request yet, such as invalid JSON. */
  input: S3Input<Name> | string;
  submitText?: string;
  success: string;
  returnTo: string;
  /** Extra buttons on the left, such as Delete. */
  secondary?: ReactNode;
  children: (error: string | undefined) => ReactNode;
}

/** A page that changes one thing with one operation. The shared schema validates the input. */
export function SettingForm<Name extends S3Operation>(props: Props<Name>) {
  const { title, description, operation, input, success, returnTo, secondary, children } = props;
  const { name, region } = useBucket();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const unsupported = useUnsupportedReason('s3', operation);
  const [submitted, setSubmitted] = useState(false);
  const save = useMutation({
    mutationFn: (valid: S3Input<Name>) => callS3(operation, region, valid),
    onSuccess: async () => {
      flashSuccess(success);
      await navigate(returnTo);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: bucketKey(name) }),
  });

  const problem =
    typeof input === 'string'
      ? input
      : s3Inputs[operation].safeParse(input).error?.issues[0]?.message;

  return (
    <ContentLayout
      header={
        <Header variant="h1" description={description}>
          {title}
        </Header>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(true);
          if (typeof input !== 'string' && !problem && !save.isPending) save.mutate(input);
        }}
      >
        <Form
          secondaryActions={secondary}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button formAction="none" variant="link" onClick={() => void navigate(returnTo)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={save.isPending}
                disabled={unsupported !== undefined}
                disabledReason={unsupported}
              >
                {props.submitText ?? 'Save changes'}
              </Button>
            </SpaceBetween>
          }
        >
          <SpaceBetween size="l">
            {save.isError && (
              <ErrorAlert header="The change could not be saved" error={save.error} />
            )}
            <Container>{children(submitted ? problem : undefined)}</Container>
            {typeof input !== 'string' && !problem && (
              <CliCommand service="s3api" operation={operation} region={region} input={input} />
            )}
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}
