import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { performance } from 'node:perf_hooks';
import { HttpError } from '../middleware/errors.js';
import { validateTarget } from './target.js';

function getHeaders(target, signal) {
  const { url, hostname, address, family } = target;
  const client = url.protocol === 'https:' ? https : http;

  return new Promise((resolve, reject) => {
    const request = client.request({
      hostname,
      port: url.port || undefined,
      path: url.pathname + url.search,
      method: 'GET',
      headers: { Host: url.host },
      agent: false,
      autoSelectFamily: false,
      lookup: (name, options, callback) => callback(null, address, family),
      ...(client === https && !isIP(hostname) ? { servername: hostname } : {}),
      ...(client === https ? { rejectUnauthorized: true } : {}),
      signal,
    }, (response) => {
      resolve(response.statusCode);
      response.destroy();
    });
    request.once('error', reject);
    request.once('upgrade', (response, socket) => {
      socket.destroy();
      resolve(response.statusCode);
    });
    request.end();
  });
}

export async function checkTarget(value, {
  demoTargetUrl,
  timeoutMs = 5000,
  validate = validateTarget,
  requestHeaders = getHeaders,
} = {}) {
  const started = performance.now();
  const controller = new AbortController();
  let timeout;
  const deadline = new Promise((resolve, reject) => {
    timeout = setTimeout(() => {
      controller.abort();
      reject(new Error('deadline'));
    }, timeoutMs);
  });
  const { signal } = controller;
  const elapsed = () => Math.round(performance.now() - started);
  let phase = 'dns';
  const request = async () => {
    const target = await validate(value, { demoTargetUrl, signal });
    signal.throwIfAborted();
    if (performance.now() - started >= timeoutMs) throw new Error('deadline');
    phase = 'request';
    return requestHeaders(target, signal);
  };

  try {
    const httpStatus = await Promise.race([request(), deadline]);
    if (performance.now() - started >= timeoutMs) {
      return { success: false, elapsedMs: elapsed(), failureReason: 'timeout' };
    }
    const success = httpStatus >= 200 && httpStatus < 400;
    return {
      success, elapsedMs: elapsed(), httpStatus,
      ...(success ? {} : { failureReason: 'http_status' }),
    };
  } catch (error) {
    let failureReason = phase === 'dns' ? 'dns_error' : 'network_error';
    if (error instanceof HttpError) failureReason = 'blocked_target';
    if (signal.aborted || performance.now() - started >= timeoutMs) failureReason = 'timeout';
    return { success: false, elapsedMs: elapsed(), failureReason };
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
}
