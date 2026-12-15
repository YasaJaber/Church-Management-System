const Attendance = require('../models/Attendance');
const Child = require('../models/Child');
const Class = require('../models/Class');
const User = require('../models/User');
const { cached } = require('./readCache');
const { ValidationError } = require('./errors');
const { classScope, childFilter, directory, isLeader, dayOffset, validDate, cairoDate } = require('./childQueries');

const countStatus = status => ({ $sum: { $cond: [{ $eq: ['$status', status] }, 1, 0] } });
const rate = (n, total) => total ? n / total * 100 : 0;

async function attendanceByClass(scope, dates, ids) {
  const match = { type: 'child', date: { $in: dates } };
  // A single class can use the indexed person/date keys without joining all classes.
  if (scope) {
    if (!ids.length) return [];
    match.person = { $in: ids };
  }
  // For church-wide summaries resolve the child's current class, not the historic one.
  const membership = scope ? [] : [
    { $lookup: { from: Child.collection.name, localField: 'person', foreignField: '_id', as: 'child' } },
    { $unwind: '$child' },
    { $match: { 'child.isActive': true } },
  ];
  return Attendance.aggregate([
    { $match: match },
    ...membership,
    { $group: {
      _id: { date: '$date', class: scope ? { $literal: scope } : '$child.class' },
      present: countStatus('present'), absent: countStatus('absent'),
    } },
  ]);
}

async function summary(user, { classId, date, weekly }, today = cairoDate()) {
  const scope = classScope(user, classId);
  const leader = isLeader(user);
  if (date && !validDate(date)) throw new ValidationError('تاريخ غير صحيح');
  const friday = dayOffset(today, -((new Date(today).getUTCDay() + 2) % 7));
  const weeks = leader || weekly === 'true' ? [-21, -14, -7, 0].map(n => dayOffset(friday, n)) : [];
  const ttl = date && date < dayOffset(today, -7) && friday !== today ? 900 : 60;
  return cached('stats', ['summary', user.role, scope, today, date, weeks.length], ttl, async () => {
    const ids = scope ? await Child.distinct('_id', childFilter(scope)) : null;
    const selected = date || (await Attendance.findOne({ type: 'child', ...(ids && { person: { $in: ids } }) })
      .select('date').sort({ date: -1 }).lean())?.date || today;
    // Current membership determines the roster even when the child has changed classes.
    const [classes, rows] = await Promise.all([
      directory(user),
      attendanceByClass(scope, [...new Set([selected, ...weeks])], ids),
    ]);
    const roster = classes.filter(c => !scope || String(scope) === String(c._id));
    const totalChildren = roster.reduce((sum, c) => sum + c.count, 0);
    const sum = (day, field) => rows.reduce((n, row) => n + (row._id.date === day ? row[field] : 0), 0);
    const presentToday = sum(selected, 'present');
    const byClass = new Map(rows.filter(r => r._id.date === selected).map(r => [String(r._id.class), r.present]));
    const classStats = roster.filter(c => c.count && !/تجريبي|اختبار|test|experimental/i.test(c.name)).map(c => {
      const present = byClass.get(String(c._id)) || 0;
      return { className: c.name, totalChildren: c.count, presentToday: present, attendanceRate: rate(present, c.count) };
    }).sort((a, b) => b.attendanceRate - a.attendanceRate);
    const weeklyStats = weeks.map(day => {
      const present = sum(day, 'present');
      return { date: day, total: totalChildren, present, rate: rate(present, totalChildren) };
    });
    return {
      date: selected, totalChildren, presentToday, absentToday: sum(selected, 'absent'),
      attendanceRate: rate(presentToday, totalChildren), weeklyStats, classStats,
      classes: classes.map(({ _id, name }) => ({ _id, name })),
    };
  });
}

// The dashboard uses recorded attendance, including its original class, as denominator.
async function churchStats(user, today = cairoDate()) {
  const scope = classScope(user);
  return cached('stats', ['church', user.role, scope, today], 60, async () => {
    const [totalChildren, totalClasses, totalServants, rows] = await Promise.all([
      Child.countDocuments(childFilter(scope)),
      scope ? 1 : Class.countDocuments(),
      User.countDocuments({ role: 'servant', ...(scope && { assignedClass: scope }) }),
      Attendance.aggregate([
        { $match: { type: 'child', ...(scope && { class: scope }), date: { $gte: dayOffset(today, -7), $lte: today } } },
        { $group: { _id: '$date', present: countStatus('present'), absent: countStatus('absent') } },
      ]),
    ]);
    const day = rows.find(row => row._id === today);
    const presentToday = day?.present || 0, absentToday = day?.absent || 0;
    const current = day ? [day] : rows;
    const attendanceRate = Math.round(rate(
      current.reduce((sum, r) => sum + r.present, 0),
      current.reduce((sum, r) => sum + r.present + r.absent, 0)
    ));
    return {
      totalChildren, totalClasses, totalServants, presentToday, absentToday, attendanceRate,
      date: today, userRole: user.role, isClassSpecific: !!scope,
      insights: {
        attendanceStatus: attendanceRate >= 80 ? 'ممتاز' : attendanceRate >= 60 ? 'جيد' : 'يحتاج تحسين',
        todayStatus: day ? 'تم تسجيل الحضور' : 'لم يتم تسجيل الحضور بعد',
      },
    };
  });
}

module.exports = { summary, churchStats };
