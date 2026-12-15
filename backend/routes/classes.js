const express = require("express");
const Class = require("../models/Class");
const { authMiddleware, adminOnly } = require("../middleware/auth");
const Child = require('../models/Child');
const User = require('../models/User');
const Attendance = require('../models/Attendance');
const PointCycle = require('../models/PointCycle');
const PointEntry = require('../models/PointEntry');
const PointCategory = require('../models/PointCategory');
const { asyncHandler } = require('../middleware/errorHandler');
const { classValidation } = require('../middleware/validator');
const { AuthorizationError, NotFoundError, ConflictError } = require('../utils/errors');

const { cached } = require('../utils/readCache');
const router = express.Router();

// @route   GET /api/classes
// @desc    Get all classes (role-based access)
// @access  Protected
router.get("/", authMiddleware, asyncHandler(async (req, res) => {
  let classes;

  // Role-based access control
  if (req.user.role === "admin" || req.user.role === "serviceLeader") {
    // Admin and Service Leader see all classes
    classes = await cached('classes', ['all', req.user.role], 1800, () => Class.find().sort({ order: 1 }).lean());
  } else if (
    (req.user.role === "servant" || req.user.role === "classTeacher") &&
    req.user.assignedClass
  ) {
    // Servant or Class Teacher sees only their assigned class
    classes = [req.user.assignedClass];
  } else {
    throw new AuthorizationError("ليس لديك صلاحية للوصول إلى الفصول");
  }

  res.json({
    success: true,
    data: classes,
  });
}));

// @route   GET /api/classes/:id
// @desc    Get single class details
// @access  Public
router.get("/:id", classValidation.getById, asyncHandler(async (req, res) => {
  const classData = await Class.findById(req.params.id);

  if (!classData) {
    throw new NotFoundError("الفصل غير موجود");
  }

  res.json({
    success: true,
    data: classData,
  });
}));

function classFields({ name, stage, grade, servant, isActive }) {
  return { name, stage, grade, servant, isActive };
}

router.post('/', authMiddleware, adminOnly, classValidation.create, asyncHandler(async (req, res) => {
  const last = await Class.findOne().select('order').sort({ order: -1 }).lean();
  const data = await Class.create({ ...classFields(req.body), order: (last?.order || 0) + 1 });
  res.status(201).json({ success: true, data });
}));

router.put('/:id', authMiddleware, adminOnly, classValidation.getById, classValidation.create,
  asyncHandler(async (req, res) => {
    const data = await Class.findByIdAndUpdate(req.params.id, { $set: classFields(req.body) },
      { new: true, runValidators: true });
    if (!data) throw new NotFoundError('الفصل غير موجود');
    res.json({ success: true, data });
  }));

router.delete('/:id', authMiddleware, adminOnly, classValidation.getById, asyncHandler(async (req, res) => {
  const id = req.params.id;
  const references = await Promise.all([
    User.exists({ assignedClass: id }), Class.exists({ _id: id, 'servants.0': { $exists: true } }),
    ...[Child, Attendance, PointCycle, PointEntry, PointCategory].map(model => model.exists({ class: id })),
  ]);
  if (references.some(Boolean)) throw new ConflictError('لا يمكن حذف فصل مرتبط بأطفال أو مستخدمين أو سجلات حضور أو نقاط');
  if (!await Class.findByIdAndDelete(id)) throw new NotFoundError('الفصل غير موجود');
  res.json({ success: true });
}));

module.exports = router;
