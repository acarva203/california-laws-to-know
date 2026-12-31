// This module runs only in the scheduled handler. No HTTP route can call it.
const workflow = 'https://api.github.com/repos/acarva203/california-laws-to-know/actions/workflows/sources.yml';

function github(token, path, send, body) {
  return send(workflow + path, {
    method: body ? 'POST' : 'GET',
    // Workers supports manual redirects on every compatibility date. Treat
    // any 3xx as a failure below without forwarding authentication elsewhere.
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
    headers: {
      'Accept': 'application/vnd.github+json',
      'Authorization': 'Bearer ' + token,
      'Content-Type': 'application/json',
      'User-Agent': 'California-Laws-to-Know-Source-Clock',
      'X-GitHub-Api-Version': '2026-03-10',
    },
    body: body && JSON.stringify(body),
  });
}

// Both Monday attempts use the scheduled UTC date, even if delivery was late.
// A source change is reported as a failed job. It still counts as a review.
export async function alreadyStarted(time, token, send = fetch) {
  const day = new Date(time).toISOString().slice(0, 10);
  const query = new URLSearchParams({
    event: 'workflow_dispatch', branch: 'main', created: '>=' + day, per_page: '10',
  });
  const response = await github(token, '/runs?' + query, send);
  if (!response.ok) throw new Error('Source run lookup failed (HTTP ' + response.status + ')');
  const {workflow_runs: runs} = await response.json();
  if (!Array.isArray(runs)) throw new Error('No source run list in GitHub response');
  return runs.some(run => run.event === 'workflow_dispatch' && run.head_branch === 'main' &&
    run.created_at >= day && !['cancelled', 'skipped', 'timed_out', 'stale', 'startup_failure'].includes(run.conclusion));
}

export async function startReview(time, token, send = fetch) {
  if (!token) throw new Error('Guide Worker requires the SOURCE_DISPATCH_TOKEN secret');
  if (await alreadyStarted(time, token, send)) return 'already started';
  const response = await github(token, '/dispatches', send, {ref: 'main', inputs: {timer: true}});
  // Do not log request headers, responses or the Worker environment.
  if (!response.ok) throw new Error('Source dispatch failed (HTTP ' + response.status + ')');
  return 'dispatched';
}
