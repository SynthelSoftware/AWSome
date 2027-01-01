import { bucketName, bucketTags, regions, type Tag } from '@awsome/shared';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Form from '@cloudscape-design/components/form';
import FormField from '@cloudscape-design/components/form-field';
import Header from '@cloudscape-design/components/header';
import Input, { type InputProps } from '@cloudscape-design/components/input';
import RadioGroup from '@cloudscape-design/components/radio-group';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { CliCommand } from '../../CliCommand.tsx';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { flashSuccess, flashWarning } from '../../flash.tsx';
import { TagEditor } from '../../TagEditor.tsx';
import { useRegion } from '../../preferences.ts';
import { bucketPath, bucketsKey, callS3, findBucket } from './buckets.ts';

export function CreateBucket() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [region] = useRegion();
  const [name, setName] = useState('');
  const [versioning, setVersioning] = useState(false);
  const [tags, setTags] = useState<Tag[]>([]);
  const [checked, setChecked] = useState(false);
  const [ownedName, setOwnedName] = useState<string>();
  const nameInput = useRef<InputProps.Ref>(null);

  const input = {
    Bucket: name,
    ...(tags.length > 0 && { CreateBucketConfiguration: { Tags: tags } }),
  };
  const create = useMutation({
    mutationFn: async (target: { name: string; region: string }) => {
      // us-east-1 answers "created" for a bucket you already own, which would mislead.
      if (await findBucket(target.region, target.name)) return { created: false };
      await callS3('CreateBucket', target.region, input);
      if (!versioning) return { created: true };
      try {
        await callS3('PutBucketVersioning', target.region, {
          Bucket: target.name,
          VersioningConfiguration: { Status: 'Enabled' },
        });
        return { created: true };
      } catch {
        // The bucket exists now, so this must not look like a failed creation.
        return { created: true, versioningFailed: true };
      }
    },
    onSuccess: ({ created, versioningFailed }, target) => {
      if (!created) {
        setOwnedName(target.name);
        nameInput.current?.focus();
        return;
      }
      if (versioningFailed) {
        flashWarning(`Bucket "${target.name}" was created, but versioning could not be enabled.`);
        void navigate(`${bucketPath(target.name)}/versioning`);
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

  const tagError = bucketTags.safeParse(tags).error?.issues[0]?.message;

  const submit = () => {
    setChecked(true);
    if (invalid) nameInput.current?.focus();
    else if (!tagError && region && !create.isPending) create.mutate({ name, region });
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
                    ref={nameInput}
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
            <Container header={<Header variant="h2">Bucket Versioning</Header>}>
              <FormField
                label="Bucket Versioning"
                description="Keeps every version of an object. It can be suspended later, but not turned off."
              >
                <RadioGroup
                  value={versioning ? 'on' : 'off'}
                  onChange={({ detail }) => setVersioning(detail.value === 'on')}
                  items={[
                    { value: 'off', label: 'Disable' },
                    { value: 'on', label: 'Enable' },
                  ]}
                />
              </FormField>
            </Container>
            <Container header={<Header variant="h2">Tags - optional</Header>}>
              <FormField errorText={checked && tagError} stretch>
                <TagEditor tags={tags} limit={50} onChange={setTags} />
              </FormField>
            </Container>
            <Box color="text-body-secondary">
              New buckets block all public access and use SSE-S3 encryption. You can change both
              after creating the bucket.
            </Box>
            {region && !invalid && !tagError && (
              <CliCommand
                service="s3api"
                region={region}
                commands={[
                  {
                    operation: 'CreateBucket',
                    input: {
                      Bucket: name,
                      ...((tags.length > 0 || region !== 'us-east-1') && {
                        CreateBucketConfiguration: {
                          ...(region !== 'us-east-1' && { LocationConstraint: region }),
                          ...(tags.length > 0 && { Tags: tags }),
                        },
                      }),
                    },
                  },
                ]}
              />
            )}
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}
