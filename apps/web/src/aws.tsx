import { useQuery } from '@tanstack/react-query';
import type { z } from 'zod';
import { callAws } from './api.ts';
import { CommandForm, type CommandFormProps } from './CommandForm.tsx';
import type { Command, Runner } from './commands.ts';
import { ConfirmAction, type ConfirmProps } from './ConfirmAction.tsx';
import { useRegion } from './preferences.ts';

interface Options<Inputs> {
  /** The name the local API and the AWS CLI use. */
  service: string;
  inputs: Inputs;
  /** The field of an answer that leads to the next page, and the request field it goes into. */
  next?: [answer: string, request: string];
}
interface Reading<Data> {
  enabled?: boolean;
  /** Reads again every few seconds while this says so. Hidden tabs do not poll. */
  poll?: (data: Data) => boolean;
}

/** Everything the pages of one AWS service need to read, change and refresh its data. */
export function serviceApi<Outputs>() {
  return function create<Inputs extends Record<string, z.ZodObject>>({
    service,
    inputs,
    next = ['NextToken', 'NextToken'],
  }: Options<Inputs>) {
    type Name = keyof Inputs & string;
    type Input<N extends Name> = z.input<Inputs[N]>;
    type Output<N extends Name> = N extends keyof Outputs ? Outputs[N] : object;
    const key = [service];

    const command = <N extends Name>(operation: N, input: Input<N>): Command => ({
      operation,
      input,
    });
    const call = <N extends Name>(
      operation: N,
      region: string,
      input: Input<N>,
      signal?: AbortSignal,
    ) => callAws<Output<N>>(service, operation, region, input, signal);

    /** Follows every page of results, because filtering and sorting cover the whole list. */
    async function all<N extends Name, Item>(
      operation: N,
      region: string,
      input: Input<N>,
      pick: (output: Output<N>) => Item[] | undefined,
      signal?: AbortSignal,
    ) {
      const items: Item[] = [];
      let token: unknown;
      do {
        const page = await call(
          operation,
          region,
          { ...input, ...(token !== undefined && { [next[1]]: token }) },
          signal,
        );
        items.push(...(pick(page) ?? []));
        token = (page as Record<string, unknown>)[next[0]] || undefined;
      } while (token !== undefined);
      return items;
    }

    function useCall<N extends Name>(
      operation: N,
      input: Input<N>,
      { enabled = true, poll }: Reading<Output<N>> = {},
    ) {
      const [region] = useRegion();
      return useQuery({
        queryKey: [...key, region, operation, input],
        queryFn: ({ signal }) => call(operation, region!, input, signal),
        enabled: enabled && region !== undefined,
        refetchInterval: ({ state }) => (state.data && poll?.(state.data) ? 3_000 : false),
      });
    }
    function useAll<N extends Name, Item>(
      operation: N,
      input: Input<N>,
      pick: (output: Output<N>) => Item[] | undefined,
      { enabled = true, poll }: Reading<Item[]> = {},
    ) {
      const [region] = useRegion();
      return useQuery({
        queryKey: [...key, region, operation, input, 'all'],
        queryFn: ({ signal }) => all(operation, region!, input, pick, signal),
        enabled: enabled && region !== undefined,
        refetchInterval: ({ state }) => (state.data && poll?.(state.data) ? 3_000 : false),
      });
    }
    function useRunner(): Runner {
      const [region] = useRegion();
      return { service, region: region ?? '', key, inputs };
    }
    const Form = (props: CommandFormProps) => <CommandForm runner={useRunner()} {...props} />;
    const Confirm = (props: ConfirmProps) => <ConfirmAction runner={useRunner()} {...props} />;
    return { key, command, call, all, useCall, useAll, useRunner, Form, Confirm };
  };
}
