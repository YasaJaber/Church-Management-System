const mongoose = require('mongoose');
const Child = require('../models/Child');
const Attendance = require('../models/Attendance');
const PointCycle = require('../models/PointCycle');
const PointEntry = require('../models/PointEntry');
const GiftDelivery = require('../models/GiftDelivery');
const BirthdayGift = require('../models/BirthdayGift');
const PastoralCare = require('../models/PastoralCare');
// Registered here because the populated paths below refer to them by name.
require('../models/PointCategory');
require('../models/User');
const { classScope, childFilter, validDate, cairoDate } = require('./childQueries');
const { ValidationError, NotFoundError } = require('./errors');

const RECENT_POINTS = 20;

function nextBirthday(birthDate, today) {
  if (!validDate(birthDate)) return null;
  const year = Number(today.slice(0, 4));
  for (const y of [year, year + 1]) {
    // Feb 29 birthdays are celebrated on March 1 in non-leap years.
    const exact = y + birthDate.slice(4);
    const date = validDate(exact) ? exact : y + '-03-01';
    if (date >= today) {
      return { date, age: y - Number(birthDate.slice(0, 4)), daysLeft: (Date.parse(date) - Date.parse(today)) / 86400000 };
    }
  }
}

// Records are sorted newest first.
function attendanceSummary(records) {
  const present = records.filter(r => r.status === 'present').length;
  let maxStreak = 0, run = 0;
  for (const { status } of records) {
    run = status === 'present' ? run + 1 : 0;
    maxStreak = Math.max(maxStreak, run);
  }
  const lastMiss = records.findIndex(r => r.status !== 'present');
  return {
    total: records.length, present, absent: records.filter(r => r.status === 'absent').length,
    rate: records.length ? Math.round(present / records.length * 100) : 0,
    currentStreak: lastMiss === -1 ? records.length : lastMiss, maxStreak,
  };
}

// The same score as the class leaderboard in routes/points.js: active categories plus bonuses.
async function currentPoints(child) {
  const cycle = await PointCycle.findOne({ class: child.class._id, status: 'active' }).select('startedAt').lean();
  if (!cycle) return { score: 0, startedAt: null, categories: [], recent: [] };
  const entries = (await PointEntry.find({ cycle: cycle._id, class: child.class._id, child: child._id })
    .sort({ updatedAt: -1, createdAt: -1 }).populate('category', 'name isActive').lean())
    .filter(entry => entry.entryType === 'bonus' || entry.category?.isActive);
  const seen = new Set();
  const totals = new Map();
  const counted = [];
  for (const entry of entries) {
    let { points } = entry;
    // Entries saved before entryType existed count once per category and day, as one point.
    if (!entry.entryType) {
      const key = entry.category._id + ':' + entry.date;
      if (seen.has(key)) continue;
      seen.add(key);
      points = points > 0 ? 1 : -1;
    }
    const name = entry.entryType === 'bonus' ? 'نقاط إضافية' : entry.category.name;
    totals.set(name, (totals.get(name) || 0) + points);
    counted.push({ _id: entry._id, date: entry.date, name, points, note: entry.note || '' });
  }
  return {
    score: counted.reduce((sum, entry) => sum + entry.points, 0),
    startedAt: cycle.startedAt,
    categories: [...totals].map(([name, points]) => ({ name, points })).sort((a, b) => b.points - a.points),
    recent: counted.sort((a, b) => b.date.localeCompare(a.date)).slice(0, RECENT_POINTS),
  };
}

async function gifts(childId) {
  const [attendance, birthday] = await Promise.all([
    // Zero weeks marks a counter reset, not a gift.
    GiftDelivery.find({ child: childId, isActive: true, consecutiveWeeksEarned: { $gt: 0 } })
      .populate('deliveredBy', 'name').lean(),
    BirthdayGift.find({ child: childId }).populate('deliveredBy', 'name').lean(),
  ]);
  return [
    ...attendance.map(gift => ({ _id: gift._id, type: 'attendance', title: gift.giftType,
      date: cairoDate(gift.deliveryDate), deliveredBy: gift.deliveredBy?.name || '' })),
    ...birthday.map(gift => ({ _id: gift._id, type: 'birthday', title: 'هدية عيد ميلاد ' + gift.birthdayDate.slice(0, 4),
      date: cairoDate(gift.deliveredAt), deliveredBy: gift.deliveredBy?.name || '' })),
  ].sort((a, b) => b.date.localeCompare(a.date));
}

async function pastoralCare(childId) {
  const records = await PastoralCare.find({ child: childId }).sort({ absentDate: -1, createdAt: -1 })
    .populate('calledBy removedBy', 'name').lean();
  return records.map(record => ({
    _id: record._id, absentDate: record.absentDate, isActive: record.isActive,
    called: record.hasBeenCalled, calledBy: record.calledBy?.name || '',
    calledAt: record.calledAt && cairoDate(record.calledAt),
    reason: record.removalReason, closedBy: record.removedBy?.name || '',
    closedAt: record.removedDate && cairoDate(record.removedDate),
    notes: (record.notes || '').trim(),
  }));
}

// Everything recorded about one child the user can see.
async function childCard(user, childId, today = cairoDate()) {
  if (!mongoose.isObjectIdOrHexString(childId)) throw new ValidationError('معرّف الطفل غير صحيح');
  const child = await Child.findOne({ ...childFilter(classScope(user)), _id: childId })
    .select('name phone parentName class birthDate notes image').populate('class', 'name').lean();
  if (!child?.class) throw new NotFoundError('الطفل غير متاح');
  const [records, points, giftList, care] = await Promise.all([
    Attendance.find({ person: child._id, type: 'child' }).select('date status notes').sort({ date: -1 }).lean(),
    currentPoints(child),
    gifts(child._id),
    // The pastoral care section is closed to servants, so its history is not sent to them.
    user.role === 'servant' ? null : pastoralCare(child._id),
  ]);
  return {
    child: { ...child, nextBirthday: nextBirthday(child.birthDate, today) },
    attendance: { summary: attendanceSummary(records), records },
    points,
    gifts: giftList,
    pastoralCare: care,
  };
}

module.exports = { childCard, nextBirthday };
