const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const express = require('express');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server-core');
const Child = require('../models/Child');
const Class = require('../models/Class');
const Attendance = require('../models/Attendance');
const User = require('../models/User');
const PastoralCare = require('../models/PastoralCare');
const { birthdays } = require('../utils/childQueries');
const { cached, invalidate } = require('../utils/readCache');
const { errorHandler } = require('../middleware/errorHandler');

let db, server, base, first, second, admin, teacher, child, other;
const date = '2026-12-11';

async function request(path, user = admin, body, expected = 200, method = body ? 'POST' : 'GET') {
  const response = await fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json',
      Authorization: 'Bearer ' + jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET) },
    body: body && JSON.stringify(body),
  });
  const result = await response.json();
  assert.equal(response.status, expected, path + ': ' + result.error);
  return result;
}

before(async () => {
  process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
  db = await MongoMemoryServer.create();
  await mongoose.connect(db.getUri());
  await Promise.all([Child.init(), Attendance.init(), Class.init(), User.init()]);
  const app = express();
  app.use(express.json());
  for (const name of ['attendance', 'children', 'statistics-fresh', 'advanced-statistics', 'classes', 'pastoral-care']) {
    app.use('/' + name.replace('-fresh', ''), require('../routes/' + name));
  }
  app.use(errorHandler);
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
  [first, second] = await Class.create([1, 2].map(i =>
    ({ name: 'الفصل ' + i, stage: 'Primary', grade: String(i), order: i })));
  [admin, teacher] = await User.insertMany(['admin', 'classTeacher'].map(role =>
    ({ name: role, role, username: role, password: 'fixture', assignedClass: first._id })));
  [child, other] = await Child.create([
    { name: 'نور (جورج)', class: first._id, birthDate: '2015-12-31' },
    { name: 'مينا', class: second._id, birthDate: '2016-01-01' },
  ]);
  await Child.insertMany(Array.from({ length: 35 }, () => ({ name: 'مكرر', class: first._id })));
});

after(async () => {
  server?.close();
  await mongoose.disconnect();
  await db?.stop();
});

test('cursor ties, literal substring, filtered totals, and class boundaries', async () => {
  const one = await request('/children/page', teacher);
  const two = await request('/children/page?cursor=' + one.nextCursor, teacher);
  assert.equal(one.data.length, 30);
  assert.equal(two.nextCursor, null);
  assert.equal(new Set([...one.data, ...two.data].map(row => row._id)).size, 36);
  const search = '/children/page?q=' + encodeURIComponent('مكرر');
  const hits = await request(search, teacher);
  assert.equal((await request(search + '&cursor=' + hits.nextCursor, teacher)).data.length, 5);
  const q = encodeURIComponent('(جور');
  assert.equal((await request('/children/page?q=' + q)).data[0]._id, child.id);
  assert.equal((await request('/children/directory?q=' + q)).data[0].count, 1);
  assert.equal((await request('/children/directory', teacher)).data.length, 1);
  await request('/children/page?cursor=x', teacher, null, 400);
  await request('/children/page?limit=101', teacher, null, 400);
  await request('/children/page?classId=' + second.id, teacher, null, 403);
  await request('/statistics/summary?classId=' + second.id, teacher, null, 403);
});

test('historical class, missing children, batch upserts, pastoral care, and cache invalidation', async () => {
  await Attendance.create([child._id, new mongoose.Types.ObjectId()].map(person =>
    ({ date, person, type: 'child', personModel: 'Child', recordedBy: admin._id, class: second._id, status: 'absent' })));
  const url = '/statistics/summary?date=' + date;
  const before = (await request(url, teacher)).data;
  assert.equal(before.absentToday, 1);
  assert.equal(before.classStats[0].totalChildren, 36);
  assert.equal((await request(url)).data.absentToday, 1);
  assert.equal((await request('/pastoral-care/absent-children', teacher)).data.length, 1);
  assert.equal((await request('/children/statistics/individual/' + child.id, teacher)).data.summary.absentCount, 1);
  await request('/children/statistics/individual/' + other.id, teacher, null, 404);
  assert.equal(before.totalChildren, 36);
  assert.equal(before.weeklyStats.length, 0);
  await PastoralCare.create({ child: child._id, addedBy: admin._id, absentDate: date });
  const body = { date, attendanceData: [
    { childId: child.id, status: 'present' }, { childId: other.id, status: 'absent' },
    { childId: child.id, status: 'absent' }, { childId: 'bad', status: 'present' },
  ] };
  const batch = (await request('/attendance/batch', teacher, body)).data;
  assert.deepEqual(batch.summary, { total: 4, successful: 1, failed: 3 });
  assert.equal(batch.successful[0].action, 'updated');
  assert.equal((await request('/pastoral-care/absent-children', teacher)).data.length, 0);
  assert.equal(await PastoralCare.countDocuments({ isActive: true }), 0);
  assert.equal(String((await Attendance.findOne({ person: child._id })).class), second.id);
  assert.equal((await request(url, teacher)).data.presentToday, 1);
  assert.equal((await request(url, teacher)).data.classStats[0].presentToday, 1);
  assert.equal((await request(url)).data.weeklyStats.length, 4);
  await request('/attendance/mark-all-present', teacher, { date, classId: second.id }, 403);
  for (let i = 0; i < 2; i++) {
    assert.equal((await request('/attendance/mark-all-present', teacher, { date, classId: first.id })).count, 36);
  }
  assert.equal(await Attendance.countDocuments({ date }), 37);
  assert.equal((await request('/statistics/summary', teacher)).data.presentToday, 36);
  assert.equal((await request('/attendance/children-with-status?date=' + date, teacher)).data.length, 36);
  assert.equal((await request('/children/statistics/by-class')).data[0].children[0].totalAttendance, 1);
  assert.equal((await request('/statistics/church')).data.totalChildren, 37);
  assert.equal((await request('/statistics/children-by-class')).data[0].activeChildren, 36);
  assert.equal((await request('/advanced-statistics/class-comparison')).data.classComparisons.length, 2);
});

test('individual attendance updates and deletion keep summaries current', async () => {
  const day = '2026-11-06';
  const url = '/statistics/summary?date=' + day;
  const record = { date: day, childId: child.id, status: 'present' };
  await request('/attendance', teacher, { ...record, childId: other.id }, 404);
  await request('/attendance', teacher, record);
  assert.equal((await request(url)).data.presentToday, 1);
  await request('/attendance', teacher, { ...record, status: 'absent' });
  assert.equal((await request(url)).data.absentToday, 1);
  await request('/attendance/' + child.id + '/' + day, teacher, undefined, 200, 'DELETE');
  assert.equal((await request(url)).data.absentToday, 0);
});

test('birthdays across year boundary, backfill and invalidation after writes', async () => {
  await Child.collection.updateOne({ _id: child._id }, { $unset: { birthMonthDay: 1, nameTrigrams: 1 } });
  await Child.prepareSearch();
  assert.equal((await request('/children/page?q=' + encodeURIComponent('جورج'))).data.length, 1);
  assert.equal((await Child.prepareBirthdays()).modifiedCount, 1);
  assert.equal((await Child.prepareBirthdays()).modifiedCount, 0);
  const week = await birthdays(admin, '2026-12-31');
  assert.equal(week.totalBirthdays, 2);
  assert.equal(week.data.find(x => x.class._id === second.id).children[0].age, 11);
  const url = '/children/directory';
  assert.equal((await request(url)).data[0].count, 36);
  const saved = (await request('/children', admin, { name: 'جديد', classId: first.id, birthDate: '2012-12-31' }, 201)).data;
  assert.equal((await request(url)).data[0].count, 37);
  assert.equal(saved.nameTrigrams, undefined);
  assert.equal((await birthdays(admin, '2026-12-31')).totalBirthdays, 3);
  await request('/children/' + saved._id, admin, { name: 'اسم جديد', classId: second.id, birthDate: '' }, 200, 'PUT');
  assert.equal((await request(url)).data[0].count, 36);
  assert.equal((await birthdays(admin, '2026-12-31')).totalBirthdays, 2);
  assert.equal((await request('/children/page?q=' + encodeURIComponent('اسم'))).data.length, 1);
  await request('/children/' + saved._id, admin, undefined, 200, 'DELETE');
  assert.equal((await request(url)).data[1].count, 1);
});

test('reads coalesce and stale work cannot overwrite newer results', async () => {
  let finish;
  const slow = cached('stats', ['race'], 60, () => new Promise(resolve => { finish = resolve; }));
  const same = cached('stats', ['race'], 60, () => 99);
  invalidate('stats');
  assert.equal(await cached('stats', ['race'], 60, () => 2), 2);
  finish(1);
  assert.deepEqual(await Promise.all([slow, same]), [1, 1]);
  assert.equal(await cached('stats', ['race'], 60, () => 3), 2);
});
