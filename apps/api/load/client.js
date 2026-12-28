import http from 'k6/http';
import exec from 'k6/execution';
// The runner injects a fresh loopback workload via stdin. Never print request data.
/* global workload, console */
export const options = {
  vus: workload.clients,
  iterations: workload.rows.length,
  maxDuration: '90s',
};
export default function () {
  const i = exec.scenario.iterationInTest;
  const row = workload.rows[i];
  const start = Date.now();
  const response = http.post(workload.url, JSON.stringify(row.body), {
    headers: {
      Cookie: row.cookie,
      'Content-Type': 'application/json',
      'X-GateGrid': '1',
      'Idempotency-Key': row.key,
    },
    redirects: 0,
    timeout: '15s',
  });
  const end = Date.now();
  let outcome = 'error';
  try {
    const data = response.json('data');
    if (response.status === 201 && data.ticketId) outcome = 'created';
    if (response.status === 200 && ['accepted', 'duplicate'].includes(data.decision))
      outcome = data.decision;
  } catch {
    /* Count malformed replies as errors. */
  }
  console.log(
    'GG ' + [i, start, end, response.timings.duration, response.status, outcome].join(' '),
  );
}
