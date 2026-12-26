import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import https from 'node:https';
import test from 'node:test';
import { createChecker } from '../src/services/checker.js';
import { transitionHealth } from '../src/services/outage-state.js';
import { checkTarget } from '../src/services/request-check.js';
import { isPublicAddress, validateTarget } from '../src/services/target.js';

const demoUrl = 'http://127.0.0.1:4001/health';

test('rejects unsafe addresses, credentials, protocols and mixed DNS', async () => {
  for (const address of [
    '127.0.0.1', '100.64.0.1', '169.254.169.254', '10.0.0.1', '172.17.0.1', '192.168.0.1',
    '0.0.0.0', '224.0.0.1', '::1', 'fe80::1', 'fc00::1', '::ffff:a00:1', '2001:db8::1',
  ]) assert.equal(isPublicAddress(address), false, address);
  assert.equal(isPublicAddress('2606:4700:4700::1111'), true);
  for (const url of ['http://localhost./', 'http://0x7f000001/', 'http://user@1.1.1.1/', 'ftp://1.1.1.1/']) {
    await assert.rejects(validateTarget(url));
  }
  await assert.rejects(validateTarget('https://example.com/', {
    lookup: async () => ['1.1.1.1', 'fd00::1'],
  }), /public address/);
});

test('development exception matches only the configured demo URL', async () => {
  assert.equal((await validateTarget(demoUrl, { demoTargetUrl: demoUrl })).address, '127.0.0.1');
  for (const url of [demoUrl + '?test=1', demoUrl + '/', 'http://localhost:4001/health',
    'http://127.0.0.1:4002/health', 'http://127.0.0.1:4001/other']) {
    await assert.rejects(validateTarget(url, { demoTargetUrl: demoUrl }));
  }
  await assert.rejects(validateTarget(demoUrl));
});

test('HTTPS request pins the address, verifies the hostname and never follows a redirect', async (t) => {
  let calls = 0;
  let destroyed = false;
  t.mock.method(https, 'request', (options, onResponse) => {
    calls++;
    assert.equal(options.hostname, 'example.com');
    assert.equal(options.headers.Host, 'example.com:8443');
    assert.equal(options.servername, 'example.com');
    assert.equal(options.rejectUnauthorized, true);
    assert.equal(options.method, 'GET');
    assert.equal(options.path, '/monitor?x=1');
    options.lookup('example.com', {}, (error, address, family) => {
      assert.equal(error, null);
      assert.equal(address, '1.1.1.1');
      assert.equal(family, 4);
    });
    const request = new EventEmitter();
    request.end = () => onResponse({
      statusCode: 302,
      headers: { location: demoUrl },
      destroy() { destroyed = true; },
    });
    return request;
  });
  const result = await checkTarget('https://example.com:8443/monitor?x=1', {
    validate: (value, options) => validateTarget(value, { ...options, lookup: async () => ['1.1.1.1'] }),
  });
  assert.equal(result.success, true);
  assert.equal(result.httpStatus, 302);
  assert.equal(calls, 1);
  assert.equal(destroyed, true);
});

test('deadline covers stalled DNS and stalled headers', async () => {
  const never = () => new Promise(() => {});
  const dns = await checkTarget(demoUrl, {
    timeoutMs: 10, validate: never, requestHeaders: () => assert.fail('DNS timed out first'),
  });
  assert.equal(dns.failureReason, 'timeout');
  const headers = await checkTarget(demoUrl, {
    timeoutMs: 10, demoTargetUrl: demoUrl, requestHeaders: never,
  });
  assert.equal(headers.failureReason, 'timeout');
});

test('one check per service can run while another service proceeds', async () => {
  const finish = new Map();
  const checker = createChecker({}, {
    request: (url) => new Promise((resolve) => finish.set(url, resolve)),
    persist: async () => true,
  });
  const service = (id) => ({ _id: id, url: id, intervalSeconds: 30 });
  const started = new Date();
  const first = checker.run(service('one'), started);
  const second = checker.run(service('two'), started);
  assert.equal(await checker.run(service('one'), started), false);
  assert.deepEqual([...finish.keys()], ['one', 'two']);
  finish.get('one')({ success: true });
  finish.get('two')({ success: true });
  assert.deepEqual(await Promise.all([first, second]), [true, true]);
});

test('two resets, one outage retroactive to first failure, and 40-second recovery', () => {
  let state = { health: 'up', consecutiveFailures: 0, firstFailureAt: null };
  const time = (seconds) => new Date(Date.UTC(2026, 0, 1, 12, 0, seconds));
  for (const offset of [-30, -20]) state = transitionHealth(state, { timestamp: time(offset), success: false }).state;
  state = transitionHealth(state, { timestamp: time(-10), success: true }).state;
  assert.equal(state.consecutiveFailures, 0);
  assert.equal(state.firstFailureAt, null);
  const transitions = [0, 10, 20, 30, 40].map((seconds) => {
    const change = transitionHealth(state, { timestamp: time(seconds), success: seconds === 40 });
    state = change.state;
    return change;
  });
  assert.deepEqual(transitions.map((step) => step.state.health), ['up', 'up', 'down', 'down', 'up']);
  assert.deepEqual(transitions.map((step) => step.state.consecutiveFailures), [1, 2, 3, 4, 0]);
  const starts = transitions.flatMap(({ outageStart }) => outageStart ? [outageStart] : []);
  assert.deepEqual(starts, [time(0)]);
  assert.equal(transitions[4].closeOutage, true);
  assert.equal(time(40) - starts[0], 40000);
});
