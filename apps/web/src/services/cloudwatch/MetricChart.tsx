import type { Metric, Period, Statistic } from '@awsome/shared';
import Box from '@cloudscape-design/components/box';
import LineChart from '@cloudscape-design/components/line-chart';
import { useState } from 'react';
import { Load } from '../../Load.tsx';
import { cloudwatch, metricLabel } from './cloudwatch.tsx';

interface Props {
  metrics: Metric[];
  stat: Statistic;
  period: Period;
  /** How far back it goes. */
  hours: number;
  threshold?: number;
}
const time = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const date = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

export function MetricChart({ metrics, stat, period, hours, threshold }: Props) {
  // A time that moved with every render would read the data again and again.
  const [opened] = useState(() => Date.now());
  const end = new Date(Math.ceil(opened / 1000 / period) * period * 1000);
  const start = new Date(end.getTime() - hours * 3_600_000);
  const query = cloudwatch.useCall(
    'GetMetricData',
    {
      StartTime: start.toISOString(),
      EndTime: end.toISOString(),
      MetricDataQueries: metrics.map(({ Namespace, MetricName, Dimensions }, index) => ({
        Id: `m${index}`,
        MetricStat: {
          Metric: { Namespace, MetricName, ...(Dimensions?.length && { Dimensions }) },
          Period: period,
          Stat: stat,
        },
      })),
    },
    { enabled: metrics.length > 0 },
  );
  if (!metrics.length) return <Box color="text-body-secondary">Choose a metric to draw it.</Box>;
  return (
    <Load query={query} what="metric data">
      {({ MetricDataResults = [] }) => (
        <LineChart
          height={260}
          hideFilter
          xScaleType="time"
          xDomain={[start, end]}
          xTitle="Time"
          yTitle={stat}
          ariaLabel={`${stat} of ${metrics.map(metricLabel).join('; ')}`}
          i18nStrings={{
            xTickFormatter: (value) =>
              hours > 24 ? date.format(value as Date) : time.format(value as Date),
            chartAriaRoleDescription: 'line chart',
            xAxisAriaRoleDescription: 'time axis',
            yAxisAriaRoleDescription: 'value axis',
            detailPopoverDismissAriaLabel: 'Close',
            legendAriaLabel: 'Legend',
          }}
          series={[
            ...metrics.map((metric, index) => {
              const { Timestamps = [], Values = [] } =
                MetricDataResults.find(({ Id }) => Id === `m${index}`) ?? {};
              return {
                type: 'line' as const,
                title: metricLabel(metric),
                data: Timestamps.map((at, point) => ({ x: new Date(at), y: Values[point]! })).sort(
                  (a, b) => a.x.getTime() - b.x.getTime(),
                ),
              };
            }),
            ...(threshold === undefined
              ? []
              : [{ type: 'threshold' as const, title: 'Threshold', y: threshold }]),
          ]}
          empty="No data in this time range."
        />
      )}
    </Load>
  );
}
