// Creates the PostHog dashboards of the maintainers. Needs a personal API key with the scopes
// dashboard:read, dashboard:write and insight:write, in POSTHOG_PERSONAL_API_KEY.

interface Chart {
  name: string;
  display: 'BoldNumber' | 'ActionsLineGraph' | 'ActionsBar' | 'ActionsTable';
  sql: string;
}

const month = 'timestamp > now() - INTERVAL 30 DAY';
const active = `event = 'app_active' AND ${month}`;
/** Counts each installation once, with its newest value. */
const share = (title: string, property: string): Chart => ({
  name: title,
  display: 'ActionsBar',
  sql: `SELECT value, count() AS installations FROM (
  SELECT distinct_id, argMax(coalesce(toString(properties.${property}), 'unknown'), timestamp) AS value
  FROM events WHERE ${active} GROUP BY distinct_id
) GROUP BY value ORDER BY installations DESC LIMIT 20`,
});
const activeSince = (title: string, days: number): Chart => ({
  name: title,
  display: 'BoldNumber',
  sql: `SELECT count(DISTINCT distinct_id) AS installations FROM events
WHERE event = 'app_active' AND timestamp > now() - INTERVAL ${days} DAY`,
});

export const dashboards: Record<string, Chart[]> = {
  'AWSome: installations': [
    {
      name: 'Installations, all time',
      display: 'BoldNumber',
      sql: "SELECT count(DISTINCT distinct_id) AS installations FROM events WHERE event = 'app_active'",
    },
    activeSince('Active, last 7 days', 7),
    activeSince('Active, last 30 days', 30),
    {
      name: 'Active installations per day',
      display: 'ActionsLineGraph',
      sql: `SELECT toDate(timestamp) AS day, count(DISTINCT distinct_id) AS installations
FROM events WHERE ${active} GROUP BY day ORDER BY day`,
    },
    {
      name: 'Retention by first week',
      display: 'ActionsTable',
      sql: `SELECT begun.week AS first_week,
  dateDiff('week', begun.week, toStartOfWeek(events.timestamp, 1)) AS weeks_later,
  count(DISTINCT events.distinct_id) AS installations
FROM events JOIN (
  SELECT distinct_id, toStartOfWeek(min(timestamp), 1) AS week
  FROM events WHERE event = 'app_active' GROUP BY distinct_id
) AS begun ON events.distinct_id = begun.distinct_id
WHERE events.event = 'app_active' AND begun.week > now() - INTERVAL 9 WEEK
GROUP BY first_week, weeks_later ORDER BY first_week DESC, weeks_later`,
    },
    share('Time zones', 'time_zone'),
    share('Installed with', 'installed_with'),
  ],
  'AWSome: systems and versions': [
    share('Operating systems', 'os'),
    {
      name: 'System versions',
      display: 'ActionsTable',
      sql: `SELECT properties.os AS os, properties.os_version AS version,
  count(DISTINCT distinct_id) AS installations
FROM events WHERE ${active} GROUP BY os, version ORDER BY installations DESC LIMIT 50`,
    },
    share('Processors', 'arch'),
    share('Processor cores', 'cpu_cores'),
    share('Memory in GB', 'memory_gb'),
    share('AWSome versions', 'awsome_version'),
    share('Floci versions', 'floci_version'),
    share('Docker versions', 'docker_version'),
    share('Node.js versions', 'node_version'),
    share('npm versions', 'npm_version'),
    {
      name: 'Updates per day',
      display: 'ActionsBar',
      sql: `SELECT toDate(timestamp) AS day, count() AS updates
FROM events WHERE event = 'app_updated' AND ${month} GROUP BY day ORDER BY day`,
    },
  ],
  'AWSome: features': [
    {
      name: 'Services by installations',
      display: 'ActionsBar',
      sql: `SELECT properties.service AS service, count(DISTINCT distinct_id) AS installations
FROM events WHERE event = 'feature_used' AND ${month} GROUP BY service ORDER BY installations DESC`,
    },
    {
      name: 'Operations',
      display: 'ActionsTable',
      sql: `SELECT properties.service AS service, properties.operation AS operation,
  count(DISTINCT distinct_id) AS installations, sum(toFloat(properties.count)) AS requests,
  round(100 * sum(toFloat(properties.failed)) / sum(toFloat(properties.count)), 1) AS failed_percent,
  round(sum(toFloat(properties.duration_ms)) / sum(toFloat(properties.count))) AS average_ms
FROM events WHERE event = 'feature_used' AND ${month}
GROUP BY service, operation ORDER BY installations DESC, requests DESC LIMIT 100`,
    },
    {
      name: 'Sessions per day',
      display: 'ActionsLineGraph',
      sql: `SELECT toDate(timestamp) AS day, sum(toFloat(properties.sessions)) AS sessions
FROM events WHERE ${active} GROUP BY day ORDER BY day`,
    },
    {
      name: 'Launches per day',
      display: 'ActionsLineGraph',
      sql: `SELECT toDate(timestamp) AS day, count() AS launches
FROM events WHERE event = 'app_started' AND ${month} GROUP BY day ORDER BY day`,
    },
  ],
  'AWSome: health': [
    {
      name: 'Start time in ms, by version',
      display: 'ActionsTable',
      sql: `SELECT properties.awsome_version AS version, count() AS launches,
  round(quantile(0.5)(toFloat(properties.startup_ms))) AS median,
  round(quantile(0.95)(toFloat(properties.startup_ms))) AS slowest_5_percent
FROM events WHERE event = 'app_started' AND ${month} GROUP BY version ORDER BY launches DESC`,
    },
    {
      name: 'Failed starts',
      display: 'ActionsBar',
      sql: `SELECT properties.code AS reason, count(DISTINCT distinct_id) AS installations
FROM events WHERE event = 'start_failed' AND ${month} GROUP BY reason ORDER BY installations DESC`,
    },
    {
      name: 'Errors',
      display: 'ActionsTable',
      sql: `SELECT properties.service AS service, properties.operation AS operation,
  properties.code AS code, properties.awsome_version AS version,
  count(DISTINCT distinct_id) AS installations, sum(toFloat(properties.count)) AS times
FROM events WHERE event = 'operation_failed' AND ${month}
GROUP BY service, operation, code, version ORDER BY installations DESC, times DESC LIMIT 100`,
    },
    share('Docker, last known state', 'docker_state'),
    share('Emulator, last known state', 'emulator_state'),
  ],
};

/** The first column of a chart is its horizontal axis, and the second its value. */
export const describe = ({ display, sql }: Chart) => {
  const [x, y] = [...sql.matchAll(/^SELECT (?:.*? AS )?(\w+), .*? AS (\w+)/gs)][0]?.slice(1) ?? [];
  const isChart = display === 'ActionsBar' || display === 'ActionsLineGraph';
  return {
    kind: 'DataVisualizationNode',
    source: { kind: 'HogQLQuery', query: sql },
    display,
    ...(isChart && { chartSettings: { xAxis: { column: x }, yAxis: [{ column: y }] } }),
  };
};

export async function createDashboards(host: string, project: string, key: string) {
  const call = async <T>(method: string, path: string, body?: object): Promise<T> => {
    const response = await fetch(new URL(`/api/projects/${project}/${path}`, host), {
      method,
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      ...(body && { body: JSON.stringify(body) }),
      redirect: 'error',
    });
    if (!response.ok) {
      const reason = (await response.text()).slice(0, 500);
      throw new Error(`PostHog answered ${response.status} to ${method} ${path}: ${reason}`);
    }
    return (await response.json()) as T;
  };
  const { results } = await call<{ results: { name: string }[] }>('GET', 'dashboards/?limit=500');
  for (const [name, charts] of Object.entries(dashboards)) {
    if (results.some((dashboard) => dashboard.name === name)) {
      console.log(`Exists, left as it is: ${name}`);
      continue;
    }
    const { id } = await call<{ id: number }>('POST', 'dashboards/', { name });
    for (const chart of charts) {
      const insight = { name: chart.name, query: describe(chart), dashboards: [id], saved: true };
      await call('POST', 'insights/', insight);
    }
    console.log(`Created: ${name}, with ${charts.length} reports`);
  }
}

if (import.meta.main) {
  const { POSTHOG_PERSONAL_API_KEY: key, POSTHOG_PROJECT_ID: project } = process.env;
  if (!key || !project) {
    console.error('Set POSTHOG_PERSONAL_API_KEY and POSTHOG_PROJECT_ID first.');
    process.exit(1);
  }
  await createDashboards(process.env.POSTHOG_HOST ?? 'https://eu.posthog.com', project, key);
}
