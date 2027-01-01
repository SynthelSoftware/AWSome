import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, vi } from 'vitest';
import { createDashboards, dashboards } from '../../scripts/posthog.ts';

interface Insight {
  name: string;
  dashboards: number[];
  query: { chartSettings?: { xAxis: { column: string }; yAxis: { column: string }[] } };
}

/** Checks what is sent. Whether PostHog accepts the SQL can only be seen there. */
test('creates each missing dashboard with its reports', async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const existing = Object.keys(dashboards)[0]!;
  const insights: Insight[] = [];
  const created: string[] = [];
  const server = http.createServer(async (request, response) => {
    let text = '';
    for await (const part of request.setEncoding('utf8')) text += part;
    expect(request.headers.authorization).toBe('Bearer key');
    expect(request.url).toMatch(/^\/api\/projects\/7\/(dashboards|insights)\//);
    response.setHeader('content-type', 'application/json');
    if (request.method === 'GET') return response.end(`{"results":[{"name":"${existing}"}]}`);
    const body = JSON.parse(text) as Insight;
    if (request.url!.includes('insights')) insights.push(body);
    else created.push(body.name);
    response.end(`{"id":${created.length}}`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  await createDashboards(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, '7', 'key');
  server.close();

  expect(created).toEqual(Object.keys(dashboards).slice(1));
  expect(insights.map(({ name }) => name)).toEqual(
    created.flatMap((name) => dashboards[name]!.map((chart) => chart.name)),
  );
  const charts = insights.filter(({ query }) => query.chartSettings);
  expect(charts.length).toBeGreaterThan(10);
  for (const { query } of charts) {
    expect(query.chartSettings!.xAxis.column).toMatch(/^(day|value|service|reason)$/);
    expect(query.chartSettings!.yAxis[0]!.column).toMatch(
      /^(installations|updates|sessions|launches)$/,
    );
  }
});
