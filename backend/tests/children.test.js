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
const BirthdayGift = require('../models/BirthdayGift');
const GiftDelivery = require('../models/GiftDelivery');
const PointCategory = require('../models/PointCategory');
const PointCycle = require('../models/PointCycle');
const PointEntry = require('../models/PointEntry');
const { nextBirthday } = require('../utils/childCard');
const { birthdays, deliverBirthdayGifts } = require('../utils/childQueries');
const { cached, invalidate } = require('../utils/readCache');
const { errorHandler } = require('../middleware/errorHandler');
const { generalLimiter, speedLimiter, apiLimiter } = require('../middleware/rateLimiter');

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
  app.use('/api', generalLimiter, speedLimiter, apiLimiter);
  app.use('/api/attendance', require('../routes/attendance'));
  app.use('/api/classes', require('../routes/classes'));
  for (const name of ['attendance', 'children', 'statistics-fresh', 'advanced-statistics', 'classes', 'pastoral-care', 'points', 'servants', 'servants-attendance']) {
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

test('numbered pages report totals, match the cursor order and clamp past the end', async () => {
  const one = await request('/children/page', teacher);
  const two = await request('/children/page?page=2', teacher);
  assert.deepEqual([one.page, one.total, two.page, two.total], [1, 36, 2, 36]);
  assert.deepEqual(two.data, (await request('/children/page?cursor=' + one.nextCursor, teacher)).data);
  const last = await request('/children/page?page=9', teacher);
  assert.equal(last.page, 2);
  assert.deepEqual(last.data, two.data);
  const hits = await request('/children/page?page=2&q=' + encodeURIComponent('مكرر'), teacher);
  assert.deepEqual([hits.total, hits.data.length], [35, 5]);
  const none = await request('/children/page?page=3&q=zzzz', teacher);
  assert.deepEqual([none.page, none.total, none.data.length], [1, 0, 0]);
  for (const page of ['0', '-1', 'x', '1.5']) await request('/children/page?page=' + page, teacher, null, 400);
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

test('batch replies can update the roster directly and preserve notes across status changes', async () => {
  const day = '2026-11-13';
  const roster = await Child.find({ class: first._id, isActive: true }).select('_id').lean();
  const save = async attendanceData => (await request('/attendance/batch', admin, {
    date: day, classId: first.id, attendanceData,
  })).data;
  const batch = await save(roster.map(({ _id }) => ({
    childId: String(_id), status: 'absent', notes: '  ملاحظة  ',
  })));
  assert.deepEqual(batch.summary, { total: 36, successful: 36, failed: 0 });
  const records = await Attendance.find({ date: day }).lean();
  const ids = new Map(records.map(row => [String(row.person), String(row._id)]));
  assert.equal(ids.size, roster.length);
  for (const record of batch.successful) {
    assert.equal(record.attendanceId, ids.get(record.childId));
    assert.equal(record.notes, 'ملاحظة');
    assert.equal(record.status, 'absent');
  }

  const partial = await save([child, other].map(c => ({ childId: c.id, status: 'present' })));
  assert.deepEqual(partial.summary, { total: 2, successful: 1, failed: 1 });
  assert.equal(partial.errors[0].childId, other.id);
  assert.equal(partial.successful[0].notes, 'ملاحظة');
  assert.equal(partial.successful[0].attendanceId, ids.get(child.id));
  const all = await request('/attendance/mark-all-present', teacher, { date: day, classId: first.id });
  assert.equal(all.successful.length, 36);
  assert.ok(all.successful.every(row => row.status === 'present' && row.notes === 'ملاحظة'));
  const cleared = await save([{ childId: child.id, status: 'present', notes: '' }]);
  assert.equal(cleared.successful[0].notes, '');
  assert.equal((await Attendance.findById(ids.get(child.id))).notes, '');
  assert.equal(await Attendance.countDocuments({ date: day }), 36);
});

test('autosave handles a full class on one connection and rejects another account’s queue', async () => {
  const path = '/api/attendance/batch';
  const payload = {
    userId: teacher.id, classId: first.id, date: '2026-11-20',
    attendanceData: [{ childId: child.id, status: 'present' }],
  };
  await request(path, admin, payload, 403);
  assert.equal(await Attendance.countDocuments({ date: payload.date }), 0);
  for (let i = 0; i < 105; i++) {
    payload.attendanceData[0].status = i % 2 ? 'present' : 'absent';
    const result = await request(path, teacher, payload);
    assert.equal(result.data.successful[0].status, payload.attendanceData[0].status);
  }
  const records = await Attendance.find({ date: payload.date });
  assert.equal(records.length, 1);
  assert.equal(records[0].status, 'absent');
  assert.equal(String(records[0].recordedBy), teacher.id);
  await request('/api/attendance/children-with-status?date=' + payload.date, teacher);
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
  // Shown with this week's date, not the weekday the child was born on.
  assert.equal(week.data.find(x => x.class._id === first.id).children[0].birthdayDate, '2026-12-31');
  assert.equal(week.data.find(x => x.class._id === second.id).children[0].birthdayDate, '2027-01-01');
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

test('birthday gifts stay listed until delivered, one child or the whole list at a time', async () => {
  const names = week => week.data.flatMap(group => group.children.map(c => c.birthdayDate + ' ' + c.name));
  // child (Dec 31) and other (Jan 1) are both due the week ending Fri Jan 1.
  assert.deepEqual(names(await birthdays(admin, '2026-12-31')), ['2026-12-31 نور (جورج)', '2027-01-01 مينا']);
  // Undelivered, they are still listed the following week with their celebration dates.
  assert.equal((await birthdays(admin, '2027-01-05')).totalBirthdays, 2);
  // A teacher cannot deliver for a child of another class.
  const day = '2026-12-31';
  await assert.rejects(deliverBirthdayGifts(teacher, other.id, day), { statusCode: 404 });
  assert.equal((await deliverBirthdayGifts(teacher, child.id, day)).delivered, 1);
  // The cached list is refreshed and the same gift is not counted twice.
  assert.deepEqual(names(await birthdays(admin, '2026-12-31')), ['2027-01-01 مينا']);
  await assert.rejects(deliverBirthdayGifts(admin, child.id, day), { statusCode: 404 });
  assert.equal((await deliverBirthdayGifts(admin, null, day)).delivered, 1);
  assert.equal((await birthdays(admin, '2027-01-05')).totalBirthdays, 0);
  // Over HTTP (today's real week): nothing is due, and a bad id is rejected.
  assert.equal((await request('/children/birthdays/deliver', admin, {})).delivered, 0);
  await request('/children/birthdays/deliver', teacher, { childId: 'nope' }, 400);
  // Next year's birthdays are due again.
  assert.deepEqual(names(await birthdays(admin, '2028-01-05')), ['2027-12-31 نور (جورج)', '2028-01-01 مينا']);
  // Birthdays before tracking started are never listed.
  assert.equal((await birthdays(admin, '2026-12-01')).totalBirthdays, 0);
});

test('child card gathers attendance, points, gifts, pastoral care and birthday within class scope', async () => {
  const klass = await Class.create({ name: 'فصل البطاقة', stage: 'Secondary', grade: 'card', order: 90 });
  const kid = await Child.create({ name: 'كيرلس', class: klass._id, birthDate: '2016-02-29', phone: '01000000000' });
  const [leader, servant] = await User.insertMany(['classTeacher', 'servant'].map(role =>
    ({ name: 'card-' + role, role, username: 'card-' + role, password: 'fixture', assignedClass: klass._id })));
  const url = '/children/' + kid.id + '/card';

  const empty = (await request(url, leader)).data;
  assert.deepEqual(empty.attendance, {
    summary: { total: 0, present: 0, absent: 0, rate: 0, currentStreak: 0, maxStreak: 0 }, records: [] });
  assert.deepEqual([empty.points.score, empty.gifts, empty.pastoralCare], [0, [], []]);

  // Oldest to newest: three present, one absent, two present.
  const days = ['2026-11-06', '2026-11-13', '2026-11-20', '2026-11-27', '2026-12-04', '2026-12-11'];
  await Attendance.insertMany(days.map((day, i) => ({ date: day, person: kid._id, type: 'child', personModel: 'Child',
    recordedBy: admin._id, class: klass._id, status: i === 3 ? 'absent' : 'present' })));

  const [active, inactive] = await PointCategory.create([true, false].map(isActive =>
    ({ class: klass._id, name: isActive ? 'حفظ' : 'قديم', isActive, createdBy: admin._id })));
  const [done, cycle] = await PointCycle.create([{ class: klass._id, status: 'completed' }, { class: klass._id }]);
  const entry = { class: klass._id, child: kid._id, cycle: cycle._id, date: '2026-12-11', createdBy: admin._id };
  await PointEntry.create([
    { ...entry, category: active._id, points: 5 }, { ...entry, category: active._id, points: -2 },
    { ...entry, entryType: 'bonus', points: 4 }, { ...entry, category: inactive._id, points: 50 },
    { ...entry, cycle: done._id, category: active._id, points: 100 },
  ]);
  // Entries from before entryType existed: repeated ones count once per category and day.
  await PointEntry.collection.insertMany([3, 8].map((points, i) =>
    ({ ...entry, category: active._id, date: '2026-12-04', points, updatedAt: new Date(2026, 11, 4 + i) })));

  await GiftDelivery.create([0, 4].map(weeks => ({ child: kid._id, deliveredBy: admin._id,
    consecutiveWeeksEarned: weeks, deliveryDate: new Date('2026-12-0' + (weeks + 1) + 'T12:00:00Z') })));
  await BirthdayGift.create({ child: kid._id, birthdayDate: '2026-03-01', deliveredBy: admin._id,
    deliveredAt: new Date('2026-03-06T12:00:00Z') });
  await PastoralCare.create({ child: kid._id, addedBy: admin._id, absentDate: '2026-11-27', hasBeenCalled: true,
    calledBy: admin._id, calledAt: new Date('2026-11-28T12:00:00Z'), isActive: false, removalReason: 'attended' });

  const card = (await request(url, leader)).data;
  assert.deepEqual(card.attendance.summary, { total: 6, present: 5, absent: 1, rate: 83, currentStreak: 2, maxStreak: 3 });
  assert.equal(card.attendance.records[0].date, '2026-12-11');
  assert.equal(card.points.score, 8);
  assert.deepEqual(card.points.categories, [{ name: 'حفظ', points: 4 }, { name: 'نقاط إضافية', points: 4 }]);
  // The card and the points section must always agree.
  const board = (await request('/points?classId=' + klass.id, leader)).data.leaderboard;
  assert.equal(board.find(row => row._id === kid.id).score, card.points.score);
  // The counter reset (zero weeks) is not a gift.
  assert.deepEqual(card.gifts.map(gift => [gift.type, gift.date]), [['attendance', '2026-12-05'], ['birthday', '2026-03-06']]);
  assert.deepEqual([card.pastoralCare.length, card.pastoralCare[0].calledBy, card.pastoralCare[0].calledAt, card.pastoralCare[0].reason],
    [1, 'admin', '2026-11-28', 'attended']);

  // Servants have no pastoral care section; other classes and bad ids are refused.
  assert.equal((await request(url, servant)).data.pastoralCare, null);
  await request(url, teacher, null, 404);
  await request('/children/nope/card', leader, null, 400);
  assert.equal((await request(url)).data.child.name, 'كيرلس');

  assert.deepEqual(nextBirthday('2016-02-29', '2026-12-15'), { date: '2027-03-01', age: 11, daysLeft: 76 });
  assert.deepEqual(nextBirthday('2016-02-29', '2028-02-29'), { date: '2028-02-29', age: 12, daysLeft: 0 });
  assert.equal(nextBirthday(null, '2026-12-15'), null);
  // Later tests count the servants.
  await User.deleteMany({ _id: { $in: [leader._id, servant._id] } });
});

test('class writes refresh cached class names, rosters and statistics without deleting linked data', async () => {
  const groups = async () => (await request('/children/directory')).data;
  const classes = async () => (await request('/classes')).data;
  const stats = async () => (await request('/statistics/church')).data;
  const initial = (await classes()).length;
  assert.equal((await groups()).length, initial);
  assert.equal((await stats()).totalClasses, initial);
  const fields = { name: 'فصل إضافي', grade: 'ثالثة', stage: 'Primary', servant: 'مينا' };
  await request('/classes', teacher, fields, 403);
  const created = (await request('/classes', admin, fields, 201)).data;
  assert.equal((await classes()).length, initial + 1);
  assert.equal((await stats()).totalClasses, initial + 1);
  assert.equal((await groups()).find(row => row._id === created._id).name, fields.name);
  const url = '/classes/' + created._id;
  await request(url, admin, { ...fields, name: 'اسم جديد' }, 200, 'PUT');
  assert.equal((await classes()).find(row => row._id === created._id).name, 'اسم جديد');
  assert.equal((await groups()).find(row => row._id === created._id).name, 'اسم جديد');
  await request('/classes/' + first.id, admin, null, 409, 'DELETE');
  await request(url, admin, null, 200, 'DELETE');
  assert.equal((await groups()).length, initial);
  assert.equal((await stats()).totalClasses, initial);
});

test('class statistics use the selected roster and isolate weekly and filtered results', async () => {
  const day = '2026-12-18';
  await request('/attendance', admin, { childId: other.id, date: day, status: 'present' });
  assert.equal((await request('/statistics/summary')).data.date, day);
  assert.equal((await request('/statistics/summary', teacher)).data.date, date);
  assert.equal((await request('/statistics/summary?classId=' + first.id)).data.date, date);
  assert.equal((await request('/statistics/summary?weekly=true', teacher)).data.weeklyStats.length, 4);
  assert.equal((await request('/statistics/summary', teacher)).data.weeklyStats.length, 0);
  const query = '?startDate=' + day + '&endDate=' + day + '&classId=' + second.id;
  const trends = (await request('/advanced-statistics/attendance-trends' + query)).data;
  assert.equal(trends.totalRecords, 1);
  assert.equal(trends.trends[0].classes[second.id].present, 1);
  const comparison = (await request('/advanced-statistics/class-comparison' + query)).data;
  assert.equal(comparison.classComparisons.length, 1);
  assert.equal(comparison.classComparisons[0].presentCount, 1);
  await request('/advanced-statistics/attendance-trends' + query, teacher, null, 403);
  await request('/statistics/consecutive-attendance-by-classes' + query, teacher, null, 403);
  await request('/attendance/' + other.id + '/' + day, admin, null, 200, 'DELETE');
});

test('servant assignment and excused attendance are reflected in subsequent reads', async () => {
  const account = (await request('/servants', admin, { name: 'خادم جديد', assignedClass: first.id }, 201)).data;
  assert.equal((await request('/children/directory', account)).data[0]._id, first.id);
  const path = '/servants/' + account._id;
  await request(path, admin, { assignedClass: second.id }, 200, 'PUT');
  assert.equal((await request('/children/directory', account)).data[0]._id, second.id);
  const batch = await request('/servants-attendance/batch', admin, {
    date, attendanceData: [{ servantId: account._id, status: 'excused' }],
  });
  assert.equal(batch.data.summary.successful, 1);
  assert.equal((await request('/servants/attendance?date=' + date)).data[0].status, 'excused');
  assert.equal((await request('/servants/statistics/general')).data.totalServants, 1);
  const lastFriday = (await request('/servants/statistics/follow-up')).lastFridayDate;
  await request('/servants-attendance/batch', admin, {
    date: lastFriday, attendanceData: [{ servantId: account._id, status: 'present' }],
  });
  assert.equal((await request('/servants/statistics/follow-up')).data.length, 0);
  assert.equal((await request('/servants/statistics/general')).data.attendanceRate, 100);
  if (lastFriday !== date) {
    await request('/servants-attendance/remove', admin, { servantId: account._id, date: lastFriday }, 200, 'DELETE');
  }
  await request('/servants-attendance/remove', admin, { servantId: account._id, date }, 200, 'DELETE');
  await request(path, admin, null, 200, 'DELETE');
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

test('signed-in users get their own request budget on a shared network', async () => {
  // Servants share the church's Wi-Fi: one busy user must not lock everyone else out.
  // The old per-IP budget of 100 requests failed on the 101st.
  for (let i = 0; i < 120; i++) await request('/api/classes', teacher);
  await request('/api/classes', admin);
});
