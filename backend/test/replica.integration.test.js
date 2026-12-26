import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mongoose from 'mongoose';
import supertest from 'supertest';
import { createApp } from '../src/app.js';
import { connectDB } from '../src/config/db.js';
import { CheckResult, Outage, Service } from '../src/models/monitoring.js';
import { createChecker } from '../src/services/checker.js';
import { saveCheck } from '../src/services/save-check.js';

const uri = process.env.MONGODB_TEST_URI;
const config = { jwtSecret: 'test-only-signed-token-secret-at-least-32-bytes', jwtExpiresIn: 60, demoMode: true };
const password = 'testing-account-password';
const target = { name: 'Demo service', url: 'https://1.1.1.1/' };
const time = (seconds) => new Date(Date.UTC(2026, 0, 1, 12, 0, seconds));
const failed = { success: false, elapsedMs: 30, failureReason: 'network_error' };
const succeeded = { success: true, elapsedMs: 10, httpStatus: 200 };

test('replica-set API, indexes and transactional monitoring', {
  skip: uri ? false : 'Set MONGODB_TEST_URI to a dedicated MongoDB replica set.',
}, async (t) => {
  const name = `uptimewatch_test_${randomUUID().replaceAll('-', '')}`;
  t.after(async () => {
    try {
      if (mongoose.connection.name === name) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });
  await connectDB(uri, { dbName: name });
  const request = supertest(createApp(config));
  const auth = (call, token) => call.set('Authorization', `Bearer ${token}`);

  const account = async (email) => (await request.post('/api/auth/signup').send({ email, password }).expect(201)).body;
  const alice = await account('  Alice@example.com  ');
  const bob = await account('bob@example.com');
  const create = async (body = target) =>
    (await auth(request.post('/api/services'), alice.token).send(body).expect(201)).body.service;

  await t.test('signup, login, duplicate and unauthenticated API requests', async () => {
    assert.equal(alice.user.email, 'alice@example.com');
    assert.deepEqual(Object.keys(alice.user).sort(), ['email', 'id']);
    await request.post('/api/auth/signup').send({ email: 'ALICE@example.com', password }).expect(409);
    await request.post('/api/auth/login').send({ email: 'alice@example.com', password: 'wrong-password' }).expect(401);
    await request.post('/api/auth/login').send({ email: 'invalid-address', password }).expect(400);
    const loggedIn = await request.post('/api/auth/login').send({ email: 'ALICE@example.com', password }).expect(200);
    await request.get('/api/auth/me').expect(401);
    await request.get('/api/services').expect(401);
    const result = await auth(request.get('/api/auth/me'), loggedIn.body.token).expect(200);
    assert.deepEqual(result.body.user, alice.user);
  });

  const service = await create();
  const path = `/api/services/${service._id}`;
  await t.test('owner scoping protects service CRUD and history', async () => {
    const list = await auth(request.get('/api/services'), bob.token).expect(200);
    assert.deepEqual(list.body.services, []);
    for (const call of [
      request.get(path), request.patch(path).send({ name: 'Other' }), request.delete(path),
      request.post(path + '/pause'), request.post(path + '/resume'),
      request.get(path + '/checks'), request.get(path + '/outages'),
    ]) await auth(call, bob.token).expect(404);
    await auth(request.post('/api/services'), bob.token).send({ ...target, owner: alice.user.id }).expect(400);
    await auth(request.post('/api/services'), alice.token).send({ ...target, url: 'http://127.0.0.1/' }).expect(400);
    await auth(request.patch(path), alice.token).send({ url: 'http://127.0.0.1/' }).expect(400);
    await auth(request.get(path), alice.token).expect(200);
  });

  await t.test('third failure opens one outage, a restart retains it, and recovery closes it', async () => {
    const snapshot = () => Service.findById(service._id).lean();
    let checker = createChecker(config, { request: async () => failed });
    // Use today at noon so MongoDB TTL cleanup cannot remove these checks.
    const day = new Date();
    day.setUTCHours(12, 0, 0, 0);
    const at = (seconds) => new Date(day.getTime() + seconds * 1000);

    const successfulCheck = createChecker(config, { request: async () => succeeded });
    await successfulCheck.run(await snapshot(), at(-40));
    await checker.run(await snapshot(), at(-30));
    await checker.run(await snapshot(), at(-20));
    await successfulCheck.run(await snapshot(), at(-10));
    assert.equal(await Outage.countDocuments({ service: service._id }), 0);
    assert.equal((await snapshot()).consecutiveFailures, 0);

    for (const [offset, health, count] of [[0, 'up', 1], [10, 'up', 2], [20, 'down', 3], [30, 'down', 4]]) {
      assert.equal(await checker.run(await snapshot(), at(offset)), true);
      const state = await snapshot();
      assert.equal(state.health, health);
      assert.equal(state.consecutiveFailures, count);
    }
    const [open] = await Outage.find({ service: service._id });
    const incidentPath = path + '/incidents';
    const listed = await auth(request.get(incidentPath), alice.token).expect(200);
    assert.equal(listed.body.incidents.length, 1);
    const [incident] = listed.body.incidents;
    assert.equal(incident.outage, open.id);
    assert.equal(+new Date(incident.confirmedAt), +at(20));
    const detailPath = incidentPath + '/' + incident._id;
    await auth(request.post(detailPath + '/resolve'), alice.token).expect(409);
    await auth(request.post(detailPath + '/notes').send({ text: 'Investigating' }), bob.token).expect(404);
    await auth(request.post(detailPath + '/notes').send({ text: 'Investigating' }), alice.token).expect(200);
    assert.equal(open.open, true);
    assert.equal(+open.startAt, +at(0));
    assert.equal(await Outage.countDocuments({ service: service._id }), 1);
    await assert.rejects(Outage.create({ service: service._id, startAt: at(30) }), { code: 11000 });

    await auth(request.post(path + '/pause'), alice.token).expect(200);
    assert.equal((await snapshot()).consecutiveFailures, 4);
    assert.equal(await Outage.countDocuments({ service: service._id, open: true }), 1);
    await auth(request.post(path + '/resume'), alice.token).expect(200);
    await mongoose.disconnect();
    await connectDB(uri, { dbName: name });
    checker = createChecker(config, { request: async () => succeeded });
    await checker.run(await snapshot(), at(40));

    const closed = await Outage.findById(open.id);
    assert.equal(closed.open, false);
    assert.equal(closed.closureReason, 'recovered');
    assert.equal(closed.durationMs, 40000);
    const details = { rootCause: 'Target stopped', resolutionSummary: 'Restarted and checked HTTP 200' };
    const resolve = (token, body) => auth(request.post(detailPath + '/resolve'), token).send(body);
    await resolve(bob.token, details).expect(404);
    await resolve(alice.token, { rootCause: '  ' }).expect(400);
    const resolved = await resolve(alice.token, details).expect(200);
    await resolve(alice.token, details).expect(409);
    const history = await auth(request.get(incidentPath), alice.token).expect(200);
    assert.equal(history.body.incidents[0].rootCause, details.rootCause);
    assert.equal(history.body.incidents[0].resolutionSummary, details.resolutionSummary);
    assert.ok(resolved.body.incident.resolvedAt);
    assert.equal(+new Date(resolved.body.incident.recoveredAt), +at(40));
    assert.equal(resolved.body.incident.notes[0].text, 'Investigating');
    assert.equal(+closed.endAt, +at(40));
    assert.equal((await snapshot()).health, 'up');
    assert.equal((await snapshot()).consecutiveFailures, 0);
    const indexes = await CheckResult.listIndexes();
    assert.ok(indexes.some((index) => index.key.timestamp === 1 && index.expireAfterSeconds === 604800));
  });

  await t.test('in-flight checks lose the fence after pause/resume, URL change or delete', async () => {
    const changes = [
      async (id) => {
        await auth(request.post(`/api/services/${id}/pause`), alice.token).expect(200);
        await auth(request.post(`/api/services/${id}/resume`), alice.token).expect(200);
      },
      async (id) => auth(request.patch(`/api/services/${id}`), alice.token).send({ url: 'https://8.8.8.8/' }).expect(200),
      async (id) => auth(request.delete(`/api/services/${id}`), alice.token).expect(204),
    ];
    for (const change of changes) {
      const { _id } = await create();
      const snap = await Service.findById(_id).lean();
      let finish;
      const checker = createChecker(config, { request: () => new Promise((resolve) => { finish = resolve; }) });
      const running = checker.run(snap, time(0));
      await change(_id);
      finish(failed);
      assert.equal(await running, false);
      assert.equal(await CheckResult.countDocuments({ service: _id }), 0);
      assert.equal(await Outage.countDocuments({ service: _id }), 0);
    }
  });

  await t.test('target change closes an outage, name edit preserves state, and deletes cascade', async () => {
    const { _id } = await create();
    const now = new Date();
    const snapshot = () => Service.findById(_id).lean();
    const servicePath = `/api/services/${_id}`;
    const checkId = new mongoose.Types.ObjectId();
    const summary = { ...failed, timestamp: now };
    assert.equal(await saveCheck(await snapshot(), summary, now, checkId), true);
    assert.equal(await saveCheck(await snapshot(), summary, now, checkId), true);
    assert.equal(await CheckResult.countDocuments({ service: _id }), 1);
    for (const seconds of [10, 20]) {
      await saveCheck(await snapshot(), { ...failed, timestamp: new Date(+now + seconds * 1000) }, now);
    }
    const renamed = await auth(request.patch(servicePath), alice.token).send({ name: 'Renamed' }).expect(200);
    assert.equal(renamed.body.service.health, 'down');
    const changed = await auth(request.patch(servicePath), alice.token).send({ url: 'https://8.8.8.8/' }).expect(200);
    assert.equal(changed.body.service.health, 'pending');
    assert.equal(changed.body.service.consecutiveFailures, 0);
    const old = await Outage.findOne({ service: _id });
    assert.equal(old.open, false);
    assert.equal(old.closureReason, 'target_changed');
    await auth(request.delete(servicePath), alice.token).expect(204);
    assert.equal(await CheckResult.countDocuments({ service: _id }), 0);
    assert.equal(await Outage.countDocuments({ service: _id }), 0);
  });
});
