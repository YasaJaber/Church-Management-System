const mongoose = require('mongoose');
const Child = require('../models/Child');
const Class = require('../models/Class');
const { AuthorizationError, ValidationError } = require('./errors');
const { cached } = require('./readCache');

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

async function childPage(user, { classId, q = '', cursor, limit = '30' }) {
  const scope = classScope(user, classId);
  if (typeof limit !== 'string' || !/^(?:[1-9]\d?|100)$/.test(limit)) throw new ValidationError('حجم الصفحة غير صحيح');
  const query = pageQuery(scope, q, cursor);
  return cached('children', ['page', user.role, scope, cursor, limit], q ? 0 : 300, async () => {
    const rows = await query.limit(Number(limit) + 1);
    let nextCursor = null;
    if (rows.length > Number(limit)) {
      rows.pop();
      const { name, _id } = rows[rows.length - 1];
      nextCursor = Buffer.from(JSON.stringify({ name, _id })).toString('base64url');
    }
    return { success: true, data: rows.map(({ class: classId, ...item }) => ({ ...item, classId })), nextCursor };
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

async function birthdays(user, today = cairoDate()) {
  const scope = classScope(user);
  const to = dayOffset(today, (5 - new Date(today).getUTCDay() + 7) % 7);
  const from = dayOffset(to, -6);
  return cached('children', ['birthdays', user.role, scope, from], 3600, async () => {
    const days = Array.from({ length: 7 }, (_, i) => dayOffset(from, i));
    // Each month-day maps to the date it is celebrated on this week.
    const dates = new Map(days.map(day => [day.slice(5), day]));
    // Preserve the March 1 celebration for Feb 29 in non-leap years.
    if (dates.has('03-01') && !dates.has('02-29')) dates.set('02-29', dates.get('03-01'));
    const children = await Child.find({
      ...childFilter(scope), birthMonthDay: { $in: [...dates.keys()] }
    }).select('name class image phone birthDate').populate('class', 'name').sort({ name: 1 }).lean();
    const groups = new Map();
    for (const child of children) {
      const id = String(child.class?._id || 'unknown');
      const name = child.class?.name || 'غير محدد';
      if (!groups.has(id)) groups.set(id, { class: { _id: id, name }, children: [] });
      const { _id, birthDate, image, phone } = child;
      groups.get(id).children.push({
        _id, birthDate, name: child.name, phone, image, className: name,
        thumbnail: Child.thumbnail(image),
        birthdayDate: dates.get(birthDate.slice(5)),
        age: Number(dates.get(birthDate.slice(5)).slice(0, 4)) - Number(birthDate.slice(0, 4)),
      });
    }
    return { success: true, data: [...groups.values()], totalBirthdays: children.length,
      weekRange: { from, to }, nextFriday: to };
  });
}

module.exports = { childPage, directory, pageQuery, classScope, isLeader, childFilter,
  validDate, cairoDate, dayOffset, birthdays };
