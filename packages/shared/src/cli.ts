import { fromBase64, toBase64 } from './base64.ts';

export type Shell = 'bash' | 'powershell';

/** Builds the AWS CLI call for an operation, for example "aws s3api put-bucket-cors ...". */
export function cliCommand(
  call: {
    service: string;
    operation: string;
    input: object;
    region: string;
    endpoint: string;
    /** Values inside the input that must stay out of sight. */
    secrets?: string[] | undefined;
  },
  shell: Shell,
): string {
  const hide = (_name: string, value: unknown) =>
    value !== '' && call.secrets?.includes(value as string) ? '<hidden>' : value;
  const options = Object.entries(call.input).flatMap(([name, value]: [string, unknown]) => {
    if (value === undefined) return [];
    // The CLI has its own names for these EC2 options.
    if (call.service === 'ec2' && name === 'Egress') return [value ? '--egress' : '--ingress'];
    if (call.service === 'ec2' && name === 'Icmp') {
      return [`--icmp-type-code ${quote(JSON.stringify(value), shell)}`];
    }
    if (call.operation === 'RunInstances' && name === 'MaxCount') return [];
    if (call.operation === 'RunInstances' && name === 'MinCount') {
      const { MinCount, MaxCount } = call.input as { MinCount: number; MaxCount: number };
      return [`--count ${MinCount === MaxCount ? MinCount : `${MinCount}:${MaxCount}`}`];
    }
    // The CLI encodes user data itself, but expects other binary input in Base64.
    if (name === 'UserData') return [`--user-data ${quote(fromBase64(String(value)), shell)}`];
    if (name === 'PublicKeyMaterial') return [`--public-key-material ${toBase64(String(value))}`];
    // Passwords stay out of sight.
    if (name === 'MasterUserPassword')
      return [`--master-user-password ${quote('<password>', shell)}`];
    // The code is a file, and the event and the answer of an invocation have their own options.
    if (name === 'ZipFile' || (call.operation === 'CreateFunction' && name === 'Code')) {
      return ['--zip-file fileb://function.zip'];
    }
    if (call.operation === 'Invoke' && name === 'Payload') {
      const payload = quote(String(value), shell);
      return [`--payload ${payload}`, '--cli-binary-format raw-in-base64-out', 'response.json'];
    }
    if (name === 'MapPublicIpOnLaunch') {
      const { Value } = value as { Value: boolean };
      return [Value ? '--map-public-ip-on-launch' : '--no-map-public-ip-on-launch'];
    }
    const flag = `--${kebab(name)}`;
    if (typeof value === 'boolean') return [value ? flag : `--no-${kebab(name)}`];
    const text = typeof value === 'object' ? JSON.stringify(value, hide) : String(value);
    return [`${flag} ${quote(text, shell)}`];
  });
  const lineEnd = shell === 'bash' ? ' \\\n  ' : ' `\n  ';
  return [
    `aws ${call.service} ${kebab(call.operation)}`,
    ...options,
    `--region ${call.region}`,
    `--endpoint-url ${quote(call.endpoint, shell)}`,
  ].join(lineEnd);
}

function quote(text: string, shell: Shell): string {
  if (/^[\w@%+=:,./-]+$/.test(text) && !text.startsWith('@')) return text;
  // PowerShell also treats typographic quotes as quotes, so those are doubled too.
  return shell === 'bash'
    ? `'${text.replaceAll("'", `'\\''`)}'`
    : `'${text.replace(/['\u2018\u2019\u201a\u201b]/g, '$&$&')}'`;
}

/** PutBucketCors → put-bucket-cors, CORSConfiguration → cors-configuration. */
function kebab(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
}
