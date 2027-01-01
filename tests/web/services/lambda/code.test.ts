import { runtimes, type Runtime } from '@awsome/shared';
import { expect, test } from 'vitest';
import {
  languageOf,
  pack,
  starter,
  toBytes,
  unpack,
} from '../../../../apps/web/src/services/lambda/code.ts';

test('packs and unpacks text, folders and binary files without changing them', () => {
  const files = {
    'index.mjs': 'export const handler = () => "héllo ✓";\n',
    'lib/data.json': '{}',
    'logo.png': Uint8Array.of(137, 80, 0, 255),
  };
  expect(unpack(toBytes(pack(files)))).toEqual(files);
});

test('only runtimes that need no compiler have starting code, and it fits the handler', () => {
  const without = Object.keys(runtimes).filter((name) => !starter(name as Runtime));
  expect(without.map((name) => name.replace(/[\d.]+.*$/, ''))).toEqual([
    'java',
    'java',
    'java',
    'java',
    'dotnet',
    'provided',
  ]);
  for (const name of Object.keys(runtimes)) {
    const start = starter(name as Runtime);
    if (!start) continue;
    const [file] = Object.keys(start.files);
    expect(start.handler.split('.')[0]).toBe(file!.split('.')[0]);
  }
});

test('knows the language of a file', () => {
  expect(['a.mjs', 'b.py', 'c.json', 'd.rb'].map(languageOf)).toEqual([
    'javascript',
    'python',
    'json',
    'text',
  ]);
});
