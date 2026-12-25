const express = require("express");
const mongoose = require("mongoose");
const Child = require("../models/Child");
const Class = require("../models/Class");
const Attendance = require("../models/Attendance");
const { authMiddleware, adminOrServiceLeader } = require("../middleware/auth");
const { subDays } = require("date-fns");
const { asyncHandler } = require('../middleware/errorHandler');
const { childValidation } = require('../middleware/validator');
const { AuthorizationError, NotFoundError } = require('../utils/errors');
const { logAudit, getChanges } = require('../utils/auditLogger');
const { upload, handleMulterError } = require('../middleware/upload');
const { uploadToCloudinary, deleteFromCloudinary } = require('../config/cloudinary');
const logger = require('../utils/logger');

const router = express.Router();
const { childPage, directory, birthdays, deliverBirthdayGifts, classScope, childFilter, cairoDate } = require('../utils/childQueries');
const { childCard } = require('../utils/childCard');
const { attendanceCycle, historyGroups, markerDate } = require('../utils/attendanceCycle');
const GiftDelivery = require('../models/GiftDelivery');

router.get('/page', authMiddleware, asyncHandler(async (req, res) => {
  res.json(await childPage(req.user, req.query));
}));

router.get('/directory', authMiddleware, asyncHandler(async (req, res) => {
  res.json({ success: true, data: await directory(req.user, req.query.q) });
}));

// @route   GET /api/children
// @desc    Get all children (role-based filtering)
// @access  Protected
router.get("/", authMiddleware, asyncHandler(async (req, res) => {
  let childrenQuery = {};

  // Role-based access control
  if (req.user.role === "admin" || req.user.role === "serviceLeader") {
    // Admin and Service Leader see all children
    childrenQuery = {};
  } else if (
    (req.user.role === "servant" || req.user.role === "classTeacher") &&
    req.user.assignedClass
  ) {
    // Servant or Class Teacher sees only their class children
    childrenQuery = { class: req.user.assignedClass._id };
  } else {
    throw new AuthorizationError("ليس لديك صلاحية للوصول إلى بيانات الأطفال");
  }

  const children = await Child.find({ ...childrenQuery, isActive: true })
    .populate("class")
    .sort({ name: 1 });

  res.json({
    success: true,
    data: children,
  });
}));

// @route   GET /api/children/class/:classId
// @desc    Get children by class (with permission check)
// @access  Protected
router.get("/class/:classId", authMiddleware, async (req, res) => {
  try {
    const { classId } = req.params;

    // Check if user has permission to view this class
    if (req.user.role !== "admin" && req.user.role !== "serviceLeader") {
      if (
        !req.user.assignedClass ||
        req.user.assignedClass._id.toString() !== classId
      ) {
        return res.status(403).json({
          success: false,
          error:
            "Access denied. You can only view children in your assigned class.",
        });
      }
    }

    const classChildren = await Child.find({ class: classId, isActive: true })
      .populate("class")
      .sort({ name: 1 });

    res.json({
      success: true,
      data: classChildren,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      error: "Server error",
    });
  }
});

// @route   GET /api/children/birthdays
// @desc    Get children whose birthdays fall in the week leading up to the next Friday
// @access  Protected
router.get("/birthdays", authMiddleware, asyncHandler(async (req, res) => {
  res.json(await birthdays(req.user));
}));

// @route   POST /api/children/birthdays/deliver
// @desc    Mark a birthday gift as given: one child ({ childId }) or every listed child ({})
// @access  Protected (children the user can see)
router.post("/birthdays/deliver", authMiddleware, asyncHandler(async (req, res) => {
  res.json(await deliverBirthdayGifts(req.user, req.body?.childId));
}));

// @route   GET /api/children/:id/card
// @desc    Attendance, points, gifts, pastoral care and birthday of one child
// @access  Protected (children the user can see)
router.get("/:id/card", authMiddleware, asyncHandler(async (req, res) => {
  res.json({ success: true, data: await childCard(req.user, req.params.id) });
}));

// @route   GET /api/children/:id
// @desc    Get single child details (with permission check)
// @access  Protected
router.get("/:id", authMiddleware, childValidation.getById, asyncHandler(async (req, res) => {
  const child = await Child.findById(req.params.id).populate("class");

  if (!child) {
    throw new NotFoundError("الطفل غير موجود");
  }

  // Check if user has permission to view this child
  if (req.user.role !== "admin" && req.user.role !== "serviceLeader") {
    if (
      !req.user.assignedClass ||
      child.class._id.toString() !== req.user.assignedClass._id.toString()
    ) {
      throw new AuthorizationError("يمكنك فقط عرض الأطفال في فصلك المخصص");
    }
  }

  res.json({
    success: true,
    data: child,
  });
}));

// @route   POST /api/children
// @desc    Add new child (with permission check and image upload)
// @access  Protected
router.post("/", authMiddleware, upload.single('image'), handleMulterError, async (req, res) => {
  try {
    const { name, phone, parentName, classId, notes, birthDate } = req.body;

    // فقط الاسم مطلوب
    if (!name || !name.trim()) {
      return res.status(400).json({
        success: false,
        error: "اسم الطفل مطلوب",
      });
    }

    // تحديد الفصل تلقائياً حسب المستخدم
    let targetClassId = classId;
    if (
      (req.user.role === "servant" || req.user.role === "classTeacher") &&
      req.user.assignedClass
    ) {
      // المدرس والخادم يضيفان للفصل المخصص لهم
      targetClassId = req.user.assignedClass._id.toString();
      console.log(
        `🎯 تم تعيين الفصل تلقائياً للمستخدم ${req.user.username}: ${req.user.assignedClass.name}`
      );
    }

    // التحقق من وجود الفصل
    if (!targetClassId) {
      return res.status(400).json({
        success: false,
        error: "يجب تحديد الفصل",
      });
    }

    // Find the class
    const childClass = await Class.findById(targetClassId);
    if (!childClass) {
      return res.status(404).json({
        success: false,
        error: "الفصل غير موجود",
      });
    }

    // Check if user has permission to add children to this class
    if (req.user.role !== "admin" && req.user.role !== "serviceLeader") {
      if (
        !req.user.assignedClass ||
        req.user.assignedClass._id.toString() !== targetClassId.toString()
      ) {
        return res.status(403).json({
          success: false,
          error: "يمكنك فقط إضافة أطفال لفصلك المخصص",
        });
      }
    }

    // Handle image upload to Cloudinary
    let imageUrl = null;
    let imagePublicId = null;

    if (req.file) {
      try {
        const sanitizedName = name.trim().replace(/[^a-zA-Z0-9\u0600-\u06FF]/g, '_');
        const timestamp = Date.now();
        const publicId = `child_${sanitizedName}_${timestamp}`;

        logger.info(`Uploading image for child: ${name}`);

        const uploadResult = await uploadToCloudinary(req.file.buffer, {
          folder: 'children',
          public_id: publicId,
        });

        imageUrl = uploadResult.secure_url;
        imagePublicId = uploadResult.public_id;

        logger.info(`Image uploaded successfully: ${imagePublicId}`);
      } catch (uploadError) {
        logger.error("Error uploading image to Cloudinary:", uploadError);
        return res.status(500).json({
          success: false,
          error: "فشل في رفع الصورة. يرجى المحاولة مرة أخرى",
        });
      }
    }

    // Create new child with default values
    const newChild = new Child({
      name: name.trim(),
      phone: phone ? phone.trim() : "",
      parentName: parentName ? parentName.trim() : name.trim(), // اسم الطفل كولي أمر افتراضي
      class: targetClassId,
      birthDate: birthDate || null,
      notes: notes ? notes.trim() : "",
      image: imageUrl,
      imagePublicId: imagePublicId,
    });

    // Save to database
    const savedChild = await newChild.save();
    await savedChild.populate("class");

    // تسجيل العملية في سجل المراجعة
    await logAudit({
      action: "create",
      collection: "children",
      documentId: savedChild._id,
      documentName: savedChild.name,
      user: req.user,
      classId: savedChild.class._id,
      className: savedChild.class.name,
      after: savedChild.toObject(),
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      data: savedChild.toObject({ virtuals: true }),
      message: "تم إضافة الطفل بنجاح",
    });
  } catch (error) {
    console.error("❌ Error creating child:", error);

    // التحقق من نوع الخطأ لإرسال رسالة مناسبة
    if (error.name === "ValidationError") {
      const validationErrors = Object.values(error.errors).map(
        (err) => err.message
      );
      return res.status(400).json({
        success: false,
        error: "خطأ في التحقق من البيانات",
        details: validationErrors.join(", "),
      });
    }

    res.status(500).json({
      success: false,
      error: "حدث خطأ في الخادم أثناء إضافة الطفل",
    });
  }
});

// @route   PUT /api/children/:id
// @desc    Update child information (with permission check and image upload)
// @access  Protected
router.put("/:id", authMiddleware, upload.single('image'), handleMulterError, async (req, res) => {
  try {
    console.log("\n" + "=".repeat(50));
    console.log("🔄 PUT /children/:id API CALLED");
    console.log("👤 User:", req.user?.username || "UNKNOWN");
    console.log("🔐 Role:", req.user?.role || "UNKNOWN");
    console.log("📝 Child ID:", req.params.id);
    console.log("📝 Update data:", req.body);
    console.log("📷 Has image:", !!req.file);
    console.log("=".repeat(50));

    const child = await Child.findById(req.params.id).populate("class");

    if (!child) {
      return res.status(404).json({
        success: false,
        error: "Child not found",
      });
    }

    console.log("👶 Found child:", child.name, "in class:", child.class?.name);

    // Simplified permission check: Admin and Service Leader can edit all, others can edit only their class
    const canEdit =
      req.user.role === "admin" ||
      req.user.role === "serviceLeader" ||
      (req.user.assignedClass &&
        child.class._id.toString() === req.user.assignedClass._id.toString());

    if (!canEdit) {
      console.log(
        "❌ Access denied - user class:",
        req.user.assignedClass?._id,
        "child class:",
        child.class._id
      );
      return res.status(403).json({
        success: false,
        error:
          "Access denied. You can only edit children in your assigned class.",
      });
    }

    console.log("✅ Permission granted for editing");

    const { name, phone, parentName, classId, notes, stage, grade, birthDate } = req.body;

    // Handle class change
    if (classId && classId !== child.class._id.toString()) {
      const newClass = await Class.findById(classId);
      if (!newClass) {
        return res.status(404).json({
          success: false,
          error: "Class not found",
        });
      }

      // Check if user has permission to move child to new class
      const canMoveToNewClass =
        req.user.role === "admin" ||
        req.user.role === "serviceLeader" ||
        (req.user.assignedClass &&
          req.user.assignedClass._id.toString() === classId);

      if (!canMoveToNewClass) {
        return res.status(403).json({
          success: false,
          error:
            "Access denied. You can only move children to your assigned class.",
        });
      }

      console.log("✅ Permission granted for class change to:", newClass.name);
    }

    // Handle image upload
    if (req.file) {
      try {
        // Delete old image if exists
        if (child.imagePublicId) {
          await deleteFromCloudinary(child.imagePublicId);
          logger.info(`Old image deleted: ${child.imagePublicId}`);
        }

        // Upload new image
        const childName = name || child.name;
        const sanitizedName = childName.trim().replace(/[^a-zA-Z0-9\u0600-\u06FF]/g, '_');
        const timestamp = Date.now();
        const publicId = `child_${sanitizedName}_${timestamp}`;

        const uploadResult = await uploadToCloudinary(req.file.buffer, {
          folder: 'children',
          public_id: publicId,
        });

        child.image = uploadResult.secure_url;
        child.imagePublicId = uploadResult.public_id;

        logger.info(`New image uploaded: ${child.imagePublicId}`);
      } catch (uploadError) {
        logger.error("Error updating image:", uploadError);
        return res.status(500).json({
          success: false,
          error: "فشل في تحديث الصورة",
        });
      }
    }

    // Update child fields
    if (name !== undefined) child.name = name;
    if (phone !== undefined) child.phone = phone;
    if (parentName !== undefined) child.parentName = parentName;
    if (classId !== undefined) child.class = classId;
    if (notes !== undefined) child.notes = notes;
    if (stage !== undefined) child.stage = stage;
    if (grade !== undefined) child.grade = grade;
    if (birthDate !== undefined) child.birthDate = birthDate || null;

    console.log("📝 Updating child...");

    // حفظ البيانات القديمة للـ audit log
    const oldChildData = child.toObject();

    const updatedChild = await child.save();
    await updatedChild.populate("class");

    console.log("✅ Child updated successfully:", updatedChild.name);

    // تسجيل العملية في سجل المراجعة
    const changes = getChanges(oldChildData, updatedChild.toObject());
    await logAudit({
      action: "update",
      collection: "children",
      documentId: updatedChild._id,
      documentName: updatedChild.name,
      user: req.user,
      classId: updatedChild.class._id,
      className: updatedChild.class.name,
      before: changes.before,
      after: changes.after,
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      data: updatedChild.toObject({ virtuals: true }),
      message: "Child updated successfully",
    });
  } catch (error) {
    console.error("❌ Error updating child:", error);

    // التحقق من نوع الخطأ لإرسال رسالة مناسبة
    if (error.name === "ValidationError") {
      const validationErrors = Object.values(error.errors).map(
        (err) => err.message
      );
      return res.status(400).json({
        success: false,
        error: "خطأ في التحقق من البيانات",
        details: validationErrors.join(", "),
      });
    }

    res.status(500).json({
      success: false,
      error: "حدث خطأ في الخادم أثناء تحديث بيانات الطفل",
    });
  }
});

// @route   DELETE /api/children/:id/image
// @desc    Remove child's image
// @access  Protected
router.delete("/:id/image", authMiddleware, async (req, res) => {
  try {
    const child = await Child.findById(req.params.id).populate("class");

    if (!child) {
      return res.status(404).json({
        success: false,
        error: "الطفل غير موجود",
      });
    }

    // Check permission
    const canEdit =
      req.user.role === "admin" ||
      req.user.role === "serviceLeader" ||
      (req.user.assignedClass &&
        child.class._id.toString() === req.user.assignedClass._id.toString());

    if (!canEdit) {
      return res.status(403).json({
        success: false,
        error: "ليس لديك صلاحية لتعديل هذا الطفل",
      });
    }

    if (child.imagePublicId) {
      try {
        await deleteFromCloudinary(child.imagePublicId);
        logger.info(`Image deleted from Cloudinary: ${child.imagePublicId}`);
      } catch (deleteError) {
        logger.error("Error deleting image from Cloudinary:", deleteError);
      }
    }

    child.image = null;
    child.imagePublicId = null;
    await child.save();

    res.json({
      success: true,
      data: child.toObject({ virtuals: true }),
      message: "تم حذف الصورة بنجاح",
    });
  } catch (error) {
    logger.error("Error removing child image:", error);
    res.status(500).json({
      success: false,
      error: "حدث خطأ في حذف الصورة",
    });
  }
});

// @route   DELETE /api/children/:id
// @desc    Delete child (with permission check)
// @access  Protected
router.delete("/:id", authMiddleware, async (req, res) => {
  try {
    const child = await Child.findById(req.params.id).populate("class");

    if (!child) {
      return res.status(404).json({
        success: false,
        error: "Child not found",
      });
    }

    // Check if user has permission to delete this child
    if (req.user.role !== "admin" && req.user.role !== "serviceLeader") {
      if (
        !req.user.assignedClass ||
        child.class._id.toString() !== req.user.assignedClass._id.toString()
      ) {
        return res.status(403).json({
          success: false,
          error:
            "Access denied. You can only delete children in your assigned class.",
        });
      }
    }

    // Delete image from Cloudinary if exists
    if (child.imagePublicId) {
      try {
        await deleteFromCloudinary(child.imagePublicId);
        logger.info(`Image deleted from Cloudinary: ${child.imagePublicId}`);
      } catch (deleteError) {
        logger.error("Error deleting image from Cloudinary:", deleteError);
        // Continue with deletion even if image deletion fails
      }
    }

    // حفظ البيانات للـ audit log قبل الحذف
    const childData = child.toObject();

    await Child.findByIdAndDelete(req.params.id);

    // تسجيل العملية في سجل المراجعة
    await logAudit({
      action: "delete",
      collection: "children",
      documentId: child._id,
      documentName: child.name,
      user: req.user,
      classId: child.class._id,
      className: child.class.name,
      before: childData,
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      message: "Child deleted successfully",
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      error: "Server error",
    });
  }
});

// Helper function to get Friday dates going back N weeks
const getFridayDatesBack = (weeksBack) => {
  const fridays = [];

  // Get the current date
  const now = new Date();

  // Find the most recent Friday
  let daysToSubtract = (now.getDay() - 5 + 7) % 7;
  let mostRecentFriday = subDays(now, daysToSubtract);

  // Generate Friday dates for the past N weeks
  for (let i = 0; i < weeksBack; i++) {
    const friday = subDays(mostRecentFriday, i * 7);
    fridays.push(friday.toISOString().split("T")[0]);
  }

  return fridays;
};

// @route   GET /api/children/statistics/by-class
// @desc    Get children statistics grouped by class for service leader (optimized)
// @access  Protected (Service Leader or Admin)
router.get(
  "/statistics/by-class",
  authMiddleware,
  adminOrServiceLeader,
  async (req, res) => {
    try {
      console.log(
        "🔍 Children by class statistics API called by:",
        req.user.name,
        req.user.role
      );

      // Get all classes with their children in one query
      const classes = await Class.aggregate([
        { $match: { isActive: true } },
        {
          $lookup: {
            from: "children",
            localField: "_id",
            foreignField: "class",
            as: "children",
            pipeline: [
              { $match: { isActive: true } },
              { $project: { name: 1, phone: 1, parentName: 1, image: 1, thumbnail: 1, optimizedImage: 1 } },
            ],
          },
        },
        { $sort: { stage: 1, order: 1, name: 1 } },
      ]);

      console.log(`📊 Found ${classes.length} classes, processing...`);

      const classStats = [];

      // Get Friday dates for consecutive absence check
      const fridayDates = getFridayDatesBack(4);
      console.log("📅 Checking Friday dates:", fridayDates);

      const childrenIds = classes.flatMap(item => item.children.map(child => child._id));
      const rows = await Attendance.aggregate([
        { $match: { person: { $in: childrenIds }, personModel: 'Child', type: 'child' } },
        { $group: {
          _id: '$person',
          totalAttendance: { $sum: 1 },
          presentCount: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } },
          absentCount: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } },
          recentPresent: { $addToSet: { $cond: [
            { $and: [{ $in: ['$date', fridayDates] }, { $eq: ['$status', 'present'] }] },
            '$date', null
          ] } },
        } },
      ]);
      const statsMap = new Map(rows.map(row => [String(row._id), row]));
      for (const classItem of classes) {
        const childrenWithStats = classItem.children.map((child) => {
          const childId = child._id.toString();
          const stats = statsMap.get(childId) || {
            totalAttendance: 0,
            presentCount: 0,
            absentCount: 0,
          };


          // Calculate attendance rate
          const attendanceRate =
            stats.totalAttendance > 0
              ? ((stats.presentCount / stats.totalAttendance) * 100).toFixed(1)
              : 0;

          // Calculate consecutive absences
          const firstPresent = fridayDates.findIndex(date => stats.recentPresent?.includes(date));
          const consecutiveAbsences = firstPresent < 0 ? fridayDates.length : firstPresent;

          return {
            _id: child._id,
            name: child.name,
            phone: child.phone,
            parentName: child.parentName,
            image: child.image || null,
            thumbnail: Child.thumbnail(child.image),
            optimizedImage: child.image?.replace('/upload/', '/upload/f_auto,q_auto/') || null,
            totalAttendance: stats.totalAttendance,
            presentCount: stats.presentCount,
            absentCount: stats.absentCount,
            attendanceRate: parseFloat(attendanceRate),
            consecutiveAbsences,
            needsFollowUp: consecutiveAbsences >= 3,
          };
        });

        classStats.push({
          class: {
            _id: classItem._id,
            name: classItem.name,
            stage: classItem.stage,
            grade: classItem.grade,
          },
          totalChildren: classItem.children.length,
          children: childrenWithStats,
          childrenNeedingFollowUp: childrenWithStats.filter(
            (c) => c.needsFollowUp
          ).length,
        });

        console.log(`✅ Processed class: ${classItem.name}`);
      }

      console.log(`📊 Completed statistics for ${classStats.length} classes`);

      res.json({
        success: true,
        data: classStats,
        message: "إحصائيات الأطفال مقسمة حسب الفصول",
        totalClasses: classStats.length,
        totalChildrenChecked: classStats.reduce(
          (sum, cls) => sum + cls.totalChildren,
          0
        ),
      });
    } catch (error) {
      console.error("❌ Error in children by class statistics:", error);
      res.status(500).json({
        success: false,
        error: "Server error",
      });
    }
  }
);

// @route   GET /api/children/statistics/by-class/simple
// @desc    Get simplified children statistics by class (faster version)
// @access  Protected (Service Leader or Admin)
router.get(
  "/statistics/by-class/simple",
  authMiddleware,
  adminOrServiceLeader,
  async (req, res) => {
    try {
      console.log("🔍 Simple children by class statistics API called");

      // Get all classes with children count
      const classStats = await Class.aggregate([
        { $match: { isActive: true } },
        {
          $lookup: {
            from: "children",
            localField: "_id",
            foreignField: "class",
            as: "children",
            pipeline: [
              { $match: { isActive: true } },
              { $project: { name: 1, phone: 1 } },
            ],
          },
        },
        {
          $project: {
            name: 1,
            stage: 1,
            grade: 1,
            children: 1,
            totalChildren: { $size: "$children" },
          },
        },
        { $sort: { stage: 1, order: 1, name: 1 } },
      ]);

      console.log(`📊 Found ${classStats.length} classes`);

      res.json({
        success: true,
        data: classStats.map((cls) => ({
          class: {
            _id: cls._id,
            name: cls.name,
            stage: cls.stage,
            grade: cls.grade,
          },
          totalChildren: cls.totalChildren,
          children: cls.children.map((child) => ({
            _id: child._id,
            name: child.name,
            phone: child.phone,
            // Simplified stats for faster loading
            totalAttendance: 0,
            presentCount: 0,
            absentCount: 0,
            attendanceRate: 0,
            consecutiveAbsences: 0,
            needsFollowUp: false,
          })),
          childrenNeedingFollowUp: 0,
        })),
        message: "إحصائيات مبسطة للأطفال حسب الفصول",
        totalClasses: classStats.length,
        totalChildrenChecked: classStats.reduce(
          (sum, cls) => sum + cls.totalChildren,
          0
        ),
      });
    } catch (error) {
      console.error("❌ Error in simple children statistics:", error);
      res.status(500).json({
        success: false,
        error: "Server error",
      });
    }
  }
);

// @route   GET /api/children/statistics/individual/:id
// @desc    Get detailed statistics for a single child
// @access  Protected (Service Leader or Admin)
router.get("/statistics/individual/:id", authMiddleware, async (req, res) => {
  try {
    const childId = req.params.id;
    console.log("🔍 Individual child statistics API called for:", childId);

    // Validate ObjectId
    if (!mongoose.Types.ObjectId.isValid(childId)) {
      return res.status(400).json({
        success: false,
        error: "Invalid child ID format",
      });
    }

    if (!['admin', 'serviceLeader'].includes(req.user.role) && !req.user.assignedClass?._id) {
      return res.status(403).json({ success: false, error: 'لا يوجد فصل مخصص' });
    }
    const scope = classScope(req.user);
    const child = await Child.findOne({ _id: childId, ...childFilter(scope) }).populate('class', 'name stage grade');
    if (!child) return res.status(404).json({ success: false, error: 'الطفل غير متاح' });
    const [attendanceRecords, giftMarkers] = await Promise.all([
      Attendance.find({ person: childId, type: 'child' })
        .select('date status notes').sort({ date: -1 }).lean(),
      // A marker is written on each reset and on each real gift; both close a cycle.
      GiftDelivery.find({ child: childId, isActive: true })
        .select('deliveryDate consecutiveWeeksEarned').sort({ deliveryDate: -1 }).lean(),
    ]);

    // Calculate basic statistics
    const totalRecords = attendanceRecords.length;
    const presentCount = attendanceRecords.filter(
      (r) => r.status === "present"
    ).length;
    const absentCount = attendanceRecords.filter(
      (r) => r.status === "absent"
    ).length;
    const lateCount = attendanceRecords.filter(
      (r) => r.status === "late"
    ).length;
    const attendanceRate =
      totalRecords > 0 ? ((presentCount / totalRecords) * 100).toFixed(1) : 0;

    console.log(
      `📊 Statistics: total=${totalRecords}, present=${presentCount}, absent=${absentCount}, late=${lateCount}, rate=${attendanceRate}%`
    );

    // Calculate consecutive attendance/absence streaks
    let currentStreak = 0;
    let maxPresentStreak = 0;
    let maxAbsentStreak = 0;
    let currentStreakType = null;

    // Calculate current streak from actual records (not Friday assumptions)
    if (attendanceRecords.length > 0) {
      const mostRecentStatus = attendanceRecords[0].status;
      currentStreakType = mostRecentStatus;
      currentStreak = 1;

      for (let i = 1; i < attendanceRecords.length; i++) {
        if (attendanceRecords[i].status === mostRecentStatus) {
          currentStreak++;
        } else {
          break;
        }
      }
    }

    // Calculate max streaks from historical data (oldest to newest)
    let tempPresentStreak = 0;
    let tempAbsentStreak = 0;

    // Create a copy of records in chronological order (oldest first)
    const chronologicalRecords = [...attendanceRecords].reverse();

    for (const record of chronologicalRecords) {
      if (record.status === "present") {
        tempPresentStreak++;
        tempAbsentStreak = 0;
        maxPresentStreak = Math.max(maxPresentStreak, tempPresentStreak);
      } else if (record.status === "absent") {
        tempAbsentStreak++;
        tempPresentStreak = 0;
        maxAbsentStreak = Math.max(maxAbsentStreak, tempAbsentStreak);
      } else {
        tempPresentStreak = 0;
        tempAbsentStreak = 0;
      }
    }

    const weekday = new Intl.DateTimeFormat('ar-EG', { weekday: 'long' });
    const recentActivity = attendanceRecords.map((record) => ({
      date: record.date,
      status: record.status,
      dayName: weekday.format(new Date(record.date + "T00:00:00")),
      notes: record.notes || "",
    }));

    // Monthly breakdown for the current year
    const currentYear = new Date().getFullYear();
    const monthlyBreakdown = [];

    for (let month = 1; month <= 12; month++) {
      const monthStart = `${currentYear}-${month
        .toString()
        .padStart(2, "0")}-01`;
      const monthEnd = `${currentYear}-${month.toString().padStart(2, "0")}-31`;

      const monthRecords = attendanceRecords.filter(
        (record) => record.date >= monthStart && record.date <= monthEnd
      );

      const monthPresent = monthRecords.filter(
        (r) => r.status === "present"
      ).length;
      const monthAbsent = monthRecords.filter(
        (r) => r.status === "absent"
      ).length;
      const monthTotal = monthRecords.length;
      const monthRate =
        monthTotal > 0 ? ((monthPresent / monthTotal) * 100).toFixed(1) : "0";

      if (monthTotal > 0) {
        monthlyBreakdown.push({
          month: month.toString().padStart(2, "0"),
          monthName: new Date(currentYear, month - 1).toLocaleDateString(
            "ar-EG",
            { month: "long" }
          ),
          present: monthPresent,
          absent: monthAbsent,
          total: monthTotal,
          rate: monthRate,
        });
      }
    }

    // The cycle the church actually counts: Fridays after the child's last reset marker.
    const resetDate = markerDate(giftMarkers[0]);
    const previousResetDate = markerDate(giftMarkers[1]);
    const cycle = attendanceCycle({
      records: attendanceRecords,
      resetDate,
      previousResetDate,
      today: cairoDate(),
      giftDelivered: !!previousResetDate &&
        giftMarkers.some(marker => marker.consecutiveWeeksEarned > 0 && markerDate(marker) > previousResetDate),
    });

    // The same history, grouped by the cycles the church counts instead of by month.
    const history = historyGroups({ records: attendanceRecords, markers: giftMarkers });

    const result = {
      child: {
        _id: child._id,
        name: child.name,
        phone: child.phone,
        parentName: child.parentName,
        class: child.class,
        createdAt: child.createdAt,
        image: child.image || null,
        thumbnail: child.thumbnail || null,
        optimizedImage: child.optimizedImage || null,
      },
      summary: {
        totalRecords,
        presentCount,
        absentCount,
        lateCount,
        attendanceRate: parseFloat(attendanceRate),
        currentStreak,
        currentStreakType,
        maxPresentStreak,
        maxAbsentStreak,
      },
      dates: {
        presentDates: attendanceRecords
          .filter((r) => r.status === "present")
          .map((r) => r.date),
        absentDates: attendanceRecords
          .filter((r) => r.status === "absent")
          .map((r) => r.date),
        lateDates: attendanceRecords
          .filter((r) => r.status === "late")
          .map((r) => r.date),
      },
      recentActivity,
      monthlyBreakdown,
      cycle,
      history,
    };

    console.log(`📊 Individual statistics compiled for child: ${child.name}`);

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error("❌ Error in individual child statistics:", error);
    res.status(500).json({
      success: false,
      error: "Server error",
    });
  }
});

module.exports = router;
