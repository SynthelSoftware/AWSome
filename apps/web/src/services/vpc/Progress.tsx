import type { Ec2Outputs } from '@awsome/shared';
import Alert from '@cloudscape-design/components/alert';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Header from '@cloudscape-design/components/header';
import SpaceBetween from '@cloudscape-design/components/space-between';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { callAws } from '../../api.ts';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { useRunner } from './ec2.ts';
import { LinkButton, ResourceLink } from './parts.tsx';
import { fillIds, newId, type PlanStep } from './vpcPlan.ts';

interface ProgressProps {
  plan: PlanStep[];
  title: string;
  success: string;
  /** Where to go next, once what it shows exists. */
  result: (ids: Record<string, string>) => { text: string; href: string } | '' | undefined;
}
/** Creates everything step by step. After a failure it goes on from the step that failed. */
export function Progress({ plan, title, success, result }: ProgressProps) {
  const { region, key } = useRunner();
  const queryClient = useQueryClient();
  // The steps belong to the Region the page started in, even if another is chosen meanwhile.
  const [startRegion] = useState(region);
  const [done, setDone] = useState(0);
  const [ids, setIds] = useState<Record<string, string>>({});
  const run = useMutation({
    mutationFn: async () => {
      const known = { ...ids };
      for (const [index, step] of plan.entries()) {
        if (index < done) continue;
        const { operation, creates } = step;
        const input = fillIds(step.input, known);
        const call = () => callAws('ec2', operation, startRegion, input);
        const result = await (step.wait ? untilReady(call) : call());
        if (creates) known[creates.key] = newId(operation, result);
        setIds({ ...known });
        setDone(index + 1);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  const { mutate } = run;
  useEffect(() => {
    // Started by the timer, so that React's double mount in development starts it only once.
    const timer = setTimeout(() => mutate());
    return () => clearTimeout(timer);
  }, [mutate]);

  const link = result(ids);

  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          actions={
            link && !run.isPending ? (
              <LinkButton primary href={link.href}>
                {link.text}
              </LinkButton>
            ) : undefined
          }
        >
          {title}
        </Header>
      }
    >
      <SpaceBetween size="l">
        {run.isSuccess && <Alert type="success" header={success} />}
        {run.isError && (
          <ErrorAlert
            header={`Stopped at "${plan[done]?.text}"`}
            error={run.error}
            action={<Button onClick={() => mutate()}>Continue</Button>}
          >
            What is listed as done exists. Continuing starts at the step that failed.
          </ErrorAlert>
        )}
        <Container
          header={
            <Header variant="h2" counter={`(${done}/${plan.length})`}>
              Details
            </Header>
          }
        >
          <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {plan.map(({ text, creates }, index) => {
              const id = creates && ids[creates.key];
              const status =
                index < done
                  ? 'success'
                  : index > done
                    ? 'pending'
                    : run.isError
                      ? 'error'
                      : 'in-progress';
              return (
                <li key={text}>
                  <StatusIndicator type={status}>{text}</StatusIndicator>{' '}
                  {id && creates.kind !== 'address' ? (
                    <ResourceLink kind={creates.kind} id={id} />
                  ) : (
                    id
                  )}
                </li>
              );
            })}
          </ol>
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

/** AWS needs a few minutes for a NAT gateway. */
async function untilReady(read: () => Promise<unknown>) {
  for (let tries = 0; tries < 120; tries++) {
    const gateway = ((await read()) as Ec2Outputs['DescribeNatGateways']).NatGateways?.[0];
    if (gateway?.State === 'available') return gateway;
    if (gateway && gateway.State !== 'pending') {
      throw new Error(gateway.FailureMessage ?? `The NAT gateway is ${gateway.State}.`);
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  throw new Error('The NAT gateway was not ready after 6 minutes.');
}
