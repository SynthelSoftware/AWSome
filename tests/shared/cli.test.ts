import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';
import { cliCommand, type Shell } from '../../packages/shared/src/cli.ts';

const command = (operation: string, input: object, shell: Shell = 'bash') =>
  cliCommand(
    { service: 's3api', operation, input, region: 'eu-west-1', endpoint: 'http://localhost:4566' },
    shell,
  );

test('uses AWS CLI names', () => {
  expect(command('PutBucketCors', { Bucket: 'b', CORSConfiguration: { CORSRules: [] } })).toBe(
    `aws s3api put-bucket-cors \\
  --bucket b \\
  --cors-configuration '{"CORSRules":[]}' \\
  --region eu-west-1 \\
  --endpoint-url http://localhost:4566`,
  );
  expect(command('ListObjectsV2', {})).toContain('s3api list-objects-v2 ');
});

test('code and events of Lambda functions use the options of the AWS CLI', () => {
  const lambda = (operation: string, input: object) =>
    cliCommand({ service: 'lambda', operation, input, region: 'r', endpoint: 'e' }, 'bash');
  const create = lambda('CreateFunction', { FunctionName: 'f', Code: { ZipFile: 'UEsD' } });
  expect(create).toContain('--zip-file fileb://function.zip');
  expect(create).not.toContain('UEsD');
  expect(lambda('Invoke', { FunctionName: 'f', Payload: '{"a":1}' })).toBe(
    `aws lambda invoke \\
  --function-name f \\
  --payload '{"a":1}' \\
  --cli-binary-format raw-in-base64-out \\
  response.json \\
  --region r \\
  --endpoint-url e`,
  );
});

test('the number of instances is one option', () => {
  const run = (MinCount: number, MaxCount: number) =>
    command('RunInstances', { MinCount, MaxCount, ImageId: 'ami-1' });
  expect(run(2, 2)).toContain('--count 2 ');
  expect(run(1, 3)).toContain('--count 1:3 ');
  expect(run(1, 3)).not.toMatch(/--m(in|ax)-count/);
});

test('never prints the password of a database', () => {
  const input = { DBInstanceIdentifier: 'db', MasterUserPassword: 'my-own-secret' };
  for (const operation of ['CreateDBInstance', 'ModifyDBInstance']) {
    const text = command(operation, input);
    expect(text).toContain("--master-user-password '<password>'");
    expect(text).not.toContain('my-own-secret');
  }
});

test('hides the values it is told to, wherever they are', () => {
  const input = { Parameters: [{ ParameterKey: 'Password', ParameterValue: 'my-own-secret' }] };
  const call = { service: 'cloudformation', operation: 'CreateStack', region: 'r', endpoint: 'e' };
  const text = cliCommand({ ...call, input, secrets: ['my-own-secret', ''] }, 'bash');
  expect(text).toContain('"ParameterValue":"<hidden>"');
  expect(text).not.toContain('my-own-secret');
});

const awkward = [
  `it's "quoted" $HOME \`date\` $(id) \\ ; & | %PATH%`,
  'line one\nline two',
  '\u2019; Write-Output hacked #',
  '@splat',
  '',
];

// Runs the quoted text through the real shell with a stand-in for the AWS CLI.
const hasBash = process.platform !== 'win32' && spawnSync('bash', ['--version']).status === 0;
test.runIf(hasBash).each(awkward)('bash passes %j through unchanged', (text) => {
  const script = `aws() { printf %s "$4"; }\n${command('PutObject', { Key: text })}`;
  expect(spawnSync('bash', ['-c', script], { encoding: 'utf8' }).stdout).toBe(text);
});

const hasPwsh = spawnSync('pwsh', ['-NoProfile', '-Command', '1']).status === 0;
test.runIf(hasPwsh).each(awkward)('PowerShell passes %j through unchanged', (text) => {
  const script = `function aws { [Console]::Out.Write($args[3]) }\n${command('PutObject', { Key: text }, 'powershell')}`;
  const { stdout } = spawnSync('pwsh', ['-NoProfile', '-Command', script], { encoding: 'utf8' });
  expect(stdout).toBe(text);
});
