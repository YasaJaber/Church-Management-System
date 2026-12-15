const mongoose = require('mongoose');
const Child = require('../models/Child');
const Class = require('../models/Class');
const BirthdayGift = require('../models/BirthdayGift');
const { AuthorizationError, ValidationError, NotFoundError } = require('./errors');
const { cached, invalidate } = require('./readCache');

const isLeader = user => ['admin', 'serviceLeader'].includes(user.role);

function classScope(user, requested) {
  if (requested != null && requested !== '' && !mongoose.isObjectIdOrHexString(requested)) {
    throw new ValidationError('معرّف الفصل غير صحيح');
  }
  if (isLeader(user)) return requested ? new mongoose.Types.ObjectId(requested) : null;
  const assigned = user.assignedClass?._id;
  if (!['classTeacher', 'servant'].includes(user.role) || !assigned ||
      (requested && String(assigned) !== String(requested))) throw new AuthorizationError();
  return assigned;
}

function childFilter(scope, q = '') {
  if (typeof q !== 'string' || q.length > 100) throw new ValidationError('نص البحث غير صحيح');
  const filter = { isActive: true };
  if (scope) filter.class = scope;
  if (q.trim()) filter.name = new RegExp(q.trim().replace(/[.*+?^$()|[\]\\]/g, '\\$&'), 'i');
  const suffix = Array.from(q.trim().toLowerCase()).slice(-3).join('');
  // Fall back to regex for shorter queries or scripts with special case folding.
  if (/^[a-z0-9 ء-ي٠-٩]{3}$/.test(suffix)) filter.nameTrigrams = suffix;
  return filter;
}

function pageQuery(scope, q, cursor) {
  const filter = childFilter(scope, q);
  if (cursor) {
    try {
      if (typeof cursor !== 'string' || cursor.length > 1024) throw new Error();
      const { name, _id } = JSON.parse(Buffer.from(cursor, 'base64url').toString());
      if (typeof name !== 'string' || name.length > 100 || !mongoose.isObjectIdOrHexString(_id)) throw new Error();
      // Bound the scan even if the planner chooses a single index scan over a sorted merge.
      filter.name = filter.name ? { $gte: name, $regex: filter.name } : { $gte: name };
      filter.$or = [{ name: { $gt: name } }, { name, _id: { $gt: new mongoose.Types.ObjectId(_id) } }];
    } catch {
      throw new ValidationError('مؤشر الصفحة غير صحيح');
    }
  }
  return Child.find(filter).sort({ name: 1, _id: 1 })
    .select('name class phone image birthDate notes').lean();
}

// Pages are addressed by number, or by the cursor of the previous page.
async function childPage(user, { classId, q = '', cursor, page = '1', limit = '30' }) {
  const scope = classScope(user, classId);
  if (typeof limit !== 'string' || !/^(?:[1-9]\d?|100)$/.test(limit)) throw new ValidationError('حجم الصفحة غير صحيح');
  if (typeof page !== 'string' || !/^[1-9]\d{0,5}$/.test(page)) throw new ValidationError('رقم الصفحة غير صحيح');
  const query = pageQuery(scope, q, cursor);
  const seconds = q ? 0 : 300;
  return cached('children', ['page', user.role, scope, cursor, page, limit], seconds, async () => {
    const total = await cached('children', ['total', user.role, scope], seconds, () =>
      Child.countDocuments(childFilter(scope, q)));
    // Deletions can leave the requested page past the end; serve the last one instead.
    const number = Math.min(Number(page), Math.max(1, Math.ceil(total / Number(limit))));
    if (!cursor) query.skip((number - 1) * Number(limit));
    const rows = await query.limit(Number(limit) + 1);
    let nextCursor = null;
    if (rows.length > Number(limit)) {
      rows.pop();
      const { name, _id } = rows[rows.length - 1];
      nextCursor = Buffer.from(JSON.stringify({ name, _id })).toString('base64url');
    }
    return { success: true, data: rows.map(({ class: classId, ...item }) => ({ ...item, classId })), nextCursor,
      total, page: number };
  });
}

function directory(user, q = '') {
  const scope = classScope(user);
  const filter = childFilter(scope, q);
  return cached('children', ['directory', user.role, scope], q ? 0 : 300, async () => {
    const [classes, counts] = await Promise.all([
      cached('classes', ['names', user.role, scope], 1800, () =>
        Class.find(scope ? { _id: scope } : {}).select('name description').sort({ order: 1 }).lean()),
      Child.aggregate([{ $match: filter }, { $group: { _id: '$class', count: { $sum: 1 } } }]),
    ]);
    const byClass = new Map(counts.map(row => [String(row._id), row.count]));
    return classes.map(row => ({ ...row, count: byClass.get(String(row._id)) || 0 }));
  });
}

function cairoDate(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo' }).format(now);
}

function dayOffset(date, days) {
  return new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
}

function validDate(date) {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) && dayOffset(date, 0) === date;
}

// Birthday gifts are tracked from this Saturday on; earlier birthdays are not listed as pending.
const BIRTHDAY_GIFTS_SINCE = '2026-12-12';
const isLeapYear = year => new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;

// Children whose birthday fell between the tracking start (at most a year back) and the
// coming Friday and who have not been given their gift yet.
async function birthdays(user, today = cairoDate(), since = BIRTHDAY_GIFTS_SINCE) {
  const scope = classScope(user);
  const to = dayOffset(today, (5 - new Date(today).getUTCDay() + 7) % 7);
  const weekFrom = dayOffset(to, -6);
  const yearBack = dayOffset(to, -364);
  const from = [since > yearBack ? since : yearBack, weekFrom].sort()[0];
  return cached('children', ['birthdays', user.role, scope, from, to], 3600, async () => {
    // Each month-day maps to the latest date it was or will be celebrated on in the range.
    const dates = new Map();
    for (let day = from; day <= to; day = dayOffset(day, 1)) {
      dates.set(day.slice(5), day);
      // Feb 29 birthdays are celebrated on March 1 in non-leap years.
      if (day.endsWith('-03-01') && !isLeapYear(Number(day.slice(0, 4)))) dates.set('02-29', day);
    }
    const children = await Child.find({
      ...childFilter(scope), birthMonthDay: { $in: [...dates.keys()] }
    }).select('name class image phone birthDate').populate('class', 'name').sort({ name: 1 }).lean();
    const given = new Set((await BirthdayGift.find({
      child: { $in: children.map(child => child._id) }, birthdayDate: { $in: [...dates.values()] },
    }).select('child birthdayDate').lean()).map(gift => gift.child + ':' + gift.birthdayDate));
    const pending = children
      .map(child => ({ child, birthdayDate: dates.get(child.birthDate.slice(5)) }))
      .filter(({ child, birthdayDate }) => !given.has(child._id + ':' + birthdayDate))
      .sort((a, b) => a.birthdayDate.localeCompare(b.birthdayDate));
    const groups = new Map();
    for (const { child, birthdayDate } of pending) {
      const id = String(child.class?._id || 'unknown');
      const name = child.class?.name || 'غير محدد';
      if (!groups.has(id)) groups.set(id, { class: { _id: id, name }, children: [] });
      const { _id, birthDate, image, phone } = child;
      groups.get(id).children.push({
        _id, birthDate, birthdayDate, name: child.name, phone, image, className: name,
        classId: child.class?._id, thumbnail: Child.thumbnail(image),
        age: Number(birthdayDate.slice(0, 4)) - Number(birthDate.slice(0, 4)),
      });
    }
    return { success: true, data: [...groups.values()], totalBirthdays: pending.length,
      weekRange: { from: weekFrom, to }, nextFriday: to, trackingFrom: from };
  });
}

// Marks the gift as given for one listed child, or for every child the user can see.
async function deliverBirthdayGifts(user, childId, today = cairoDate()) {
  if (childId != null && !mongoose.isObjectIdOrHexString(childId)) {
    throw new ValidationError('معرّف الطفل غير صحيح');
  }
  const list = (await birthdays(user, today)).data.flatMap(group => group.children);
  const targets = childId ? list.filter(child => String(child._id) === String(childId)) : list;
  if (childId && !targets.length) throw new NotFoundError('لا توجد هدية عيد ميلاد مستحقة لهذا الطفل');
  if (!targets.length) return { success: true, delivered: 0 };
  const deliveredBy = user._id || user.id;
  const result = await BirthdayGift.bulkWrite(targets.map(child => ({
    updateOne: {
      filter: { child: child._id, birthdayDate: child.birthdayDate },
      update: { $setOnInsert: { class: child.classId, deliveredBy, deliveredAt: new Date() } },
      upsert: true,
    },
  })), { ordered: false });
  // bulkWrite skips the model's write hooks, so drop the cached lists here.
  invalidate('children');
  return { success: true, delivered: result.upsertedCount };
}

module.exports = { childPage, directory, pageQuery, classScope, isLeader, childFilter,
  validDate, cairoDate, dayOffset, birthdays, deliverBirthdayGifts };
