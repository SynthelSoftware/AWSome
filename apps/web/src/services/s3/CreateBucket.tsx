import { bucketName, regions } from '@awsome/shared';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Form from '@cloudscape-design/components/form';
import FormField from '@cloudscape-design/components/form-field';
import Header from '@cloudscape-design/components/header';
import Input, { type InputProps } from '@cloudscape-design/components/input';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { callAws } from '../../api.ts';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { flashSuccess } from '../../flash.tsx';
import { useRegion } from '../../preferences.ts';
import { bucketsKey, findBucket } from './buckets.ts';

export function CreateBucket() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [region] = useRegion();
  const [name, setName] = useState('');
  const [checked, setChecked] = useState(false);
  const [ownedName, setOwnedName] = useState<string>();
  const input = useRef<InputProps.Ref>(null);

  const create = useMutation({
    mutationFn: async (target: { name: string; region: string }) => {
      // us-east-1 answers "created" for a bucket you already own, which would mislead.
      if (await findBucket(target.region, target.name)) return false;
      await callAws('s3', 'CreateBucket', target.region, { Bucket: target.name });
      return true;
    },
    onSuccess: (created, target) => {
      if (!created) {
        setOwnedName(target.name);
        input.current?.focus();
        return;
      }
      flashSuccess(`Successfully created bucket "${target.name}".`);
      void navigate('/s3/buckets');
    },
    // Also after a failure, because a timed out request may still have worked.
    onSettled: () => queryClient.invalidateQueries({ queryKey: bucketsKey }),
  });

  const invalid = bucketName.safeParse(name).error?.issues[0]?.message;
  const nameError =
    ownedName === name && name ? 'You already own a bucket with this name.' : checked && invalid;

  const submit = () => {
    setChecked(true);
    if (invalid) input.current?.focus();
    else if (region && !create.isPending) create.mutate({ name, region });
  };

  return (
    <ContentLayout
      header={
        <Header variant="h1" description="Buckets are containers for data stored in S3.">
          Create bucket
        </Header>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Form
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button formAction="none" variant="link" onClick={() => void navigate('/s3/buckets')}>
                Cancel
              </Button>
              <Button variant="primary" loading={create.isPending} disabled={!region}>
                Create bucket
              </Button>
            </SpaceBetween>
          }
        >
          <SpaceBetween size="l">
            {create.isError && (
              <ErrorAlert header="The bucket could not be created" error={create.error} />
            )}
            <Container header={<Header variant="h2">General configuration</Header>}>
              <SpaceBetween size="l">
                <div>
                  <Box variant="awsui-key-label">AWS Region</Box>
                  <div>
                    {regions.find(({ id }) => id === region)?.name} {region}
                  </div>
                  <Box variant="small">To use another Region, change it in the top navigation.</Box>
                </div>
                <FormField
                  label="Bucket name"
                  constraintText="3 to 63 characters. Use lowercase letters, numbers, periods and hyphens. Begin and end with a letter or number."
                  errorText={nameError}
                >
                  <Input
                    ref={input}
                    value={name}
                    onChange={({ detail }) => setName(detail.value)}
                    onBlur={() => name && setChecked(true)}
                    autoComplete={false}
                    spellcheck={false}
                    ariaRequired
                  />
                </FormField>
              </SpaceBetween>
            </Container>
            <Box color="text-body-secondary">
              Other settings, such as versioning, encryption and tags, cannot be chosen here yet.
              The emulator's defaults apply.
            </Box>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}
