import type { QueryKey } from '@tanstack/react-query';
import type { z } from 'zod';
import { callAws } from './api.ts';

/** One change, kept as data so it can be checked, shown as a CLI command and run. */
export interface Command {
  operation: string;
  input: object;
  /** Set when it goes to another service than the rest, such as IAM. */
  service?: string;
  /** Values the CLI preview must not show. */
  secrets?: string[];
}
/** One step of a deletion, with words for the person who confirms it. */
export interface Step extends Command {
  text: string;
}

/** Where a service's changes go. */
export interface Runner {
  /** The name the local API and the AWS CLI use. */
  service: string;
  region: string;
  /** Any change may affect several lists, so it refreshes every query under this key. */
  key: QueryKey;
  /** The shared schema of each operation. */
  inputs: Record<string, z.ZodType>;
}

/** Puts what earlier commands answered, such as a new ID, into the next request. */
export type Fill = (input: object, answers: unknown[]) => object;

/** Runs changes one at a time and stops at the first failure. Gives the answer to the last one. */
export async function runCommands(
  { service, region }: Runner,
  commands: Command[],
  fill: Fill = (input) => input,
) {
  const answers: unknown[] = [];
  for (const { operation, input, service: other } of commands) {
    answers.push(await callAws(other ?? service, operation, region, fill(input, answers)));
  }
  return answers.at(-1);
}
