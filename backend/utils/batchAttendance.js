const mongoose = require('mongoose');
const Child = require('../models/Child');
const Attendance = require('../models/Attendance');
const PastoralCare = require('../models/PastoralCare');
const { classScope, childFilter, validDate } = require('./childQueries');
const { ValidationError, NotFoundError } = require('./errors');
const { invalidate } = require('./readCache');

async function saveBatch(user, { date, attendanceData, classId }, markAll = false) {
  if (!validDate(date)) throw new ValidationError('تاريخ غير صحيح');
  if (markAll && !classId) throw new ValidationError('الفصل مطلوب');
  const scope = classScope(user, classId);
  const errors = [];
  const input = new Map();
  if (!markAll) {
    if (!Array.isArray(attendanceData) || !attendanceData.length) throw new ValidationError('بيانات الحضور مطلوبة');
    attendanceData.forEach((item, index) => {
      const { childId, status, notes } = item || {};
      if (!mongoose.isObjectIdOrHexString(childId) || !['present', 'absent'].includes(status) ||
          (notes !== undefined && typeof notes !== 'string') || input.has(childId.toLowerCase())) {
        errors.push({ index, error: 'بيانات غير صحيحة أو طفل مكرر' });
        return;
      }
      input.set(childId.toLowerCase(), { index, status, notes });
    });
  }
  const filter = childFilter(scope);
  if (!markAll) filter._id = { $in: [...input.keys()] };
  const children = await Child.find(filter).select('class name').lean();
  if (markAll && !children.length) throw new NotFoundError('لا يوجد أطفال في الفصل');
  const byId = new Map(children.map(child => [String(child._id), child]));
  if (markAll) children.forEach((child, index) => input.set(String(child._id), { index, status: 'present' }));
  const items = [];
  for (const [childId, record] of input) {
    const child = byId.get(childId);
    if (!child) errors.push({ index: record.index, childId, error: 'الطفل غير متاح في هذا الفصل' });
    else items.push({ child, ...record });
  }

  const operations = items.map(({ child, status, notes }) => ({
    updateOne: {
      filter: { person: child._id, date, type: 'child' },
      update: {
        // A status-only change must preserve an existing note. An explicit empty string clears it.
        $set: { status, recordedBy: user._id, ...(notes !== undefined && { notes }) },
        $setOnInsert: { class: child.class, personModel: 'Child' },
      },
      upsert: true,
    },
  }));
  if (!operations.length) return { errors, successful: [] };
  const failed = new Set();
  let result;
  try {
    result = await Attendance.bulkWrite(operations, { ordered: false });
  } catch (err) {
    if (!err.writeErrors?.length || !err.result || err.result.getWriteConcernError?.()) throw err;
    result = err.result;
    const retry = [];
    for (const { index, code } of err.writeErrors) {
      if (code === 11000) {
        // A concurrent writer inserted the same person/date/type.
        retry.push({ updateOne: { ...operations[index].updateOne, upsert: false } });
      } else failed.add(index);
    }
    if (retry.length) await Attendance.bulkWrite(retry, { ordered: false });
  } finally {
    invalidate('stats');
  }

  const written = await Attendance.find({ type: 'child', date, person: { $in: children.map(c => c._id) } })
    .select('person status notes').lean();
  const records = new Map(written.map(r => [String(r.person), r]));
  const successful = [];
  const present = [];
  items.forEach(({ child, index, status }, i) => {
    const childId = String(child._id);
    const record = records.get(childId);
    if (failed.has(i) || record?.status !== status) {
      errors.push({ index, childId, error: 'تعذر تأكيد حفظ السجل' });
      return;
    }
    if (status === 'present') present.push(child._id);
    successful.push({ childId, childName: child.name, status, notes: record.notes || '', attendanceId: record._id,
      action: result.upsertedIds[i] ? 'created' : 'updated' });
  });

  if (present.length) {
    await PastoralCare.updateMany({ child: { $in: present }, isActive: true }, [
      { $set: {
        isActive: false, removedBy: user._id, removedDate: new Date(), removalReason: 'attended',
        notes: { $concat: [{ $ifNull: ['$notes', ''] }, { $literal: '\n\nتم حذفه تلقائياً من قائمة الافتقاد عند الحضور في ' + date + ' بواسطة ' + user.name }] },
      } },
    ]);
  }
  return { successful, errors };
}

module.exports = { saveBatch };
