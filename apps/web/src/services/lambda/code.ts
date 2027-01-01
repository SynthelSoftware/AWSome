import type { Runtime } from '@awsome/shared';
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';

/** The files of a function. Text can be edited, anything else is kept as it is. */
export type Files = Record<string, string | Uint8Array>;

const strict = new TextDecoder('utf-8', { fatal: true });
function readText(bytes: Uint8Array): string | Uint8Array {
  // Larger ones are bundles that nobody edits by hand, and would slow the editor down.
  if (bytes.length > 500_000 || bytes.includes(0)) return bytes;
  try {
    return strict.decode(bytes);
  } catch {
    return bytes;
  }
}

export function toBytes(base64: string) {
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}
export const toBase64Bytes = (bytes: Uint8Array) => btoa(strFromU8(bytes, true));

export function unpack(zip: Uint8Array): Files {
  const files: Files = {};
  for (const [name, bytes] of Object.entries(unzipSync(zip))) {
    if (!name.endsWith('/')) files[name] = readText(bytes);
  }
  return files;
}
export function pack(files: Files): string {
  const entries: Zippable = {};
  for (const [name, content] of Object.entries(files)) {
    // Lambda needs to read and run the files, which zip tools store as permissions.
    entries[name] = [
      typeof content === 'string' ? strToU8(content) : content,
      { os: 3, attrs: 0o755 << 16 },
    ];
  }
  return toBase64Bytes(zipSync(entries));
}

export const languageOf = (name: string) =>
  /\.[cm]?[jt]s$/.test(name)
    ? 'javascript'
    : name.endsWith('.py')
      ? 'python'
      : name.endsWith('.json')
        ? 'json'
        : 'text';

/** What a new function starts with. Runtimes that need compiled code have nothing here. */
export function starter(runtime: Runtime): { handler: string; files: Files } | undefined {
  const message = 'Hello from AWSome!';
  if (runtime.startsWith('nodejs')) {
    return {
      handler: 'index.handler',
      files: {
        'index.mjs': `export const handler = async (event) => {
  console.log('Received', JSON.stringify(event));
  return { statusCode: 200, body: JSON.stringify('${message}') };
};
`,
      },
    };
  }
  if (runtime.startsWith('python')) {
    return {
      handler: 'lambda_function.lambda_handler',
      files: {
        'lambda_function.py': `import json


def lambda_handler(event, context):
    print("Received", json.dumps(event))
    return {"statusCode": 200, "body": json.dumps("${message}")}
`,
      },
    };
  }
  if (runtime.startsWith('ruby')) {
    return {
      handler: 'lambda_function.lambda_handler',
      files: {
        'lambda_function.rb': `require 'json'

def lambda_handler(event:, context:)
  puts "Received #{event.to_json}"
  { statusCode: 200, body: '${message}'.to_json }
end
`,
      },
    };
  }
  return undefined;
}
