import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {startReview} from '../cloudflare/source-clock.mjs';

const config = JSON.parse(readFileSync('wrangler.jsonc','utf8'));
assert.deepEqual(config.triggers.crons,['17 15,18 * * MON']);
const workflow = readFileSync('.github/workflows/sources.yml','utf8');
assert(!/^\s*schedule:/m.test(workflow));
assert.match(workflow, /^  workflow_dispatch:/m);
assert.match(workflow, /^  workflow_call:/m);
assert.match(workflow, /^  contents: read$/m);
assert(!workflow.includes('SOURCE_DISPATCH_TOKEN'));
const time = Date.parse('2027-03-15T15:17:00Z');
const base = 'https://api.github.com/repos/acarva203/california-laws-to-know/actions/workflows/sources.yml';
const key = 'fixture-only';
const run = {event:'workflow_dispatch',head_branch:'main',created_at:'2027-03-15T15:17:10Z',conclusion:null};

async function simulate(runs, expected, status = 200) {
  const calls = [];
  const send = async (url, options) => {
    calls.push(options.method);
    assert.equal(options.headers.Authorization,'Bearer '+key);
    assert.equal(options.redirect,'manual');
    if (options.method === 'GET') {
      const query = new URL(url);
      assert.equal(query.origin+query.pathname,base+'/runs');
      assert.equal(query.searchParams.get('event'),'workflow_dispatch');
      assert.equal(query.searchParams.get('branch'),'main');
      assert.equal(query.searchParams.get('created'),'>=2027-03-15');
      return Response.json({workflow_runs:runs});
    }
    assert.equal(url,base+'/dispatches');
    assert.deepEqual(JSON.parse(options.body),{ref:'main',inputs:{timer:true}});
    return new Response(null,{status});
  };
  if (status >= 300) {
    await assert.rejects(startReview(time,key,send),{message:'Source dispatch failed (HTTP '+status+')'});
  } else {
    assert.equal(await startReview(time,key,send),expected?'dispatched':'already started');
  }
  assert.deepEqual(calls,expected?['GET','POST']:['GET']);
}

await simulate([],true);
await simulate([],true,204);
await simulate([],true,307);
await simulate([],true,403);
for (const conclusion of [null, 'success', 'failure']) await simulate([{...run,conclusion}],false);
for (const conclusion of ['cancelled','skipped','timed_out']) await simulate([{...run,conclusion}],true);
await simulate([{...run,event:'push'}, {...run,head_branch:'other'},
                {...run,created_at:'2027-03-08T15:17:10Z'}],true);
await assert.rejects(startReview(time,'',()=>assert.fail('No request without a secret')),/SOURCE_DISPATCH_TOKEN/);
for (const status of [301,401,403,429,503]) {
  await assert.rejects(startReview(time,key,async () => new Response(key,{status})),
    {message:'Source run lookup failed (HTTP '+status+')'});
}
await assert.rejects(startReview(time,key,async () => Response.json({})),/No source run list/);
console.log('Source clock OK. Fixed destination, dispatch, duplicate prevention, retry handling and access failures passed.');
