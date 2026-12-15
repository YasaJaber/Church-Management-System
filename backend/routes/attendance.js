const express = require("express");
const Child = require("../models/Child");
const Attendance = require("../models/Attendance");
const User = require("../models/User");
const PastoralCare = require("../models/PastoralCare");
const { authMiddleware } = require("../middleware/auth");
const { attendanceValidation } = require("../middleware/validator");
const { logAudit } = require("../utils/auditLogger");

const router = express.Router();

const { saveBatch } = require('../utils/batchAttendance');
const { attendanceLimiter } = require('../middleware/rateLimiter');
const { AuthorizationError } = require('../utils/errors');
const { classScope, childFilter, validDate, isLeader } = require('../utils/childQueries');
const { asyncHandler } = require('../middleware/errorHandler');

router.get('/children-with-status', authMiddleware, attendanceValidation.query, asyncHandler(async (req, res) => {
  const { date, classId } = req.query;
  const scope = classScope(req.user, classId);
  const children = await Child.find(childFilter(scope))
    .select('name class image').populate('class', 'name').sort({ name: 1, _id: 1 }).lean();
  const records = date && children.length ? await Attendance.find({
    type: 'child', date, person: { $in: children.map(c => c._id) },
  }).select('person status notes').lean() : [];
  const byChild = new Map(records.map(({ person, ...record }) => [String(person), record]));
  res.json({ success: true, data: children.map(child => ({
    ...child, className: child.class?.name || 'غير محدد',
    thumbnail: Child.thumbnail(child.image),
    attendance: byChild.get(String(child._id)) || null,
  })) });
}));

// @route   GET /api/attendance/children
// @desc    Get children attendance by date and class (role-based access)
// @access  Protected
router.get("/children", authMiddleware, async (req, res) => {
  try {
    const { date, classId } = req.query;

    console.log("\n" + "=".repeat(50));
    console.log("🔍 GET /children API CALLED");
    console.log("📅 Date:", date);
    console.log("🏫 ClassId:", classId);
    console.log("👤 User:", req.user?.username || "UNKNOWN");
    console.log("🔐 Role:", req.user?.role || "UNKNOWN");
    console.log("🆕 FIXED VERSION - EXACT STRING MATCHING ONLY");
    console.log("=".repeat(50));

    // Build query - handle date matching precisely
    let query = { type: "child" };
    if (date) {
      // Convert input date to exact string match only
      query.date = date; // Exact string match for YYYY-MM-DD format only

      console.log("📅 Exact date query:");
      console.log("   Target date (string):", date);
      console.log("   Query:", JSON.stringify(query));
    }

    // Apply role-based filtering
    let targetClassId = classId;
    if (
      (req.user.role === "servant" || req.user.role === "classTeacher") &&
      req.user.assignedClass
    ) {
      // Servants and classTeachers can only see their assigned class
      targetClassId = req.user.assignedClass._id.toString();
      console.log(
        "👤 Servant/ClassTeacher access - forced classId:",
        targetClassId
      );
    } else if (
      req.user.role !== "admin" &&
      req.user.role !== "serviceLeader" &&
      !req.user.assignedClass
    ) {
      console.log(
        "❌ Access denied for non-admin/non-serviceLeader without class"
      );
      return res.status(403).json({
        success: false,
        error: "Access denied",
      });
    }

    if (targetClassId) {
      // Need to get children in that class first
      console.log("🔍 Filtering by class:", targetClassId);
      const childrenInClass = await Child.find({ class: targetClassId });
      const childIds = childrenInClass.map((child) => child._id);
      console.log("👥 Found", childrenInClass.length, "children in class");
      console.log(
        "👥 Child IDs:",
        childIds.map((id) => id.toString())
      );
      query.person = { $in: childIds };
    }

    console.log("🔍 Final query:", JSON.stringify(query));
    const attendanceRecords = await Attendance.find(query)
      .populate({
        path: "person",
        populate: { path: "class" },
      })
      .sort({ date: -1 });

    console.log("📊 Found", attendanceRecords.length, "attendance records");
    console.log(
      "📊 Records:",
      attendanceRecords.map((r) => ({
        child: r.person?.name,
        status: r.status,
        date: r.date,
      }))
    );

    // Transform data to match frontend expectations
    const transformedData = attendanceRecords.map((record) => ({
      _id: record._id,
      child: record.person,
      date:
        typeof record.date === "string"
          ? record.date
          : record.date.toISOString().split("T")[0],
      status: record.status,
      notes: record.notes,
    }));

    console.log("✅ Returning", transformedData.length, "records to frontend");
    console.log("✅ Sample data:", transformedData.slice(0, 2));

    res.json({
      success: true,
      data: transformedData,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      error: "Server error",
    });
  }
});

// @route   POST /api/attendance
// @desc    Mark attendance for a child
// @access  Protected
router.post("/", authMiddleware, attendanceValidation.mark, async (req, res) => {
  try {
    const { childId, date, status, notes } = req.body;

    if (!validDate(date) || !['present', 'absent'].includes(status)) {
      return res.status(400).json({ success: false, error: 'تاريخ أو حالة غير صحيحة' });
    }
    if (!isLeader(req.user) && !req.user.assignedClass?._id) return res.sendStatus(403);
    const child = await Child.findOne({ _id: childId, ...childFilter(classScope(req.user)) })
      .populate('class', 'name').lean();
    if (!child?.class) return res.status(404).json({ success: false, error: 'الطفل غير متاح' });
    const key = { person: child._id, date, type: 'child' };
    const update = {
      $set: { status, notes: notes || '', recordedBy: req.user._id },
      $setOnInsert: { personModel: 'Child', class: child.class._id },
    };
    const write = upsert => Attendance.findOneAndUpdate(key, update, {
      upsert, new: true, includeResultMetadata: true, runValidators: true,
    });
    let result;
    try {
      result = await write(true);
    } catch (error) {
      if (error.code !== 11000) throw error;
      result = await write(false);
    }
    const existingRecord = result.lastErrorObject.updatedExisting;
    const attendanceRecord = result.value;
    const responseData = {
      _id: attendanceRecord._id, child, date, status, notes: attendanceRecord.notes,
      recordedBy: { _id: req.user._id, name: req.user.name },
    };

    // 📋 AUDIT LOG: تسجيل عملية الحضور
    const statusAr = status === "present" ? "حاضر" : status === "absent" ? "غائب" : "متأخر";
    await logAudit({
      action: existingRecord ? "update" : "create",
      collection: "attendance",
      documentId: attendanceRecord._id,
      documentName: `${child.name} - ${statusAr}`,
      user: req.user,
      classId: child.class?._id,
      className: child.class?.name || "",
      after: {
        childName: child.name,
        date: date,
        status: statusAr,
        notes: notes || "",
      },
      ipAddress: req.ip,
    });

    // ✨ PASTORAL CARE: Automatically remove child from pastoral care list if they attended
    if (status === "present" || status === "late") {
      try {
        console.log(
          `🤝 Checking if child ${child.name} needs to be removed from pastoral care...`
        );

        const activePastoralCareRecord = await PastoralCare.findOne({
          child: childId,
          isActive: true,
        });

        if (activePastoralCareRecord) {
          activePastoralCareRecord.isActive = false;
          activePastoralCareRecord.removedBy = req.user._id;
          activePastoralCareRecord.removedDate = new Date();
          activePastoralCareRecord.removalReason = "attended";
          activePastoralCareRecord.notes += `\n\nتم حذفه تلقائياً من قائمة الافتقاد عند الحضور في ${date} بواسطة ${req.user.name}`;

          await activePastoralCareRecord.save();

          console.log(
            `✅ Child ${child.name} automatically removed from pastoral care (attended on ${date})`
          );
        } else {
          console.log(
            `ℹ️ Child ${child.name} was not in pastoral care list`
          );
        }
      } catch (pastoralCareError) {
        console.error("❌ Error updating pastoral care:", pastoralCareError);
        // Don't fail the attendance recording if pastoral care update fails
      }
    }

    res.json({
      success: true,
      data: responseData,
      message: "Attendance marked successfully",
    });
  } catch (error) {
    console.error("❌ Error in POST /attendance:", error);
    console.error("Error details:", {
      message: error.message,
      stack: error.stack,
      childId: req.body?.childId,
      date: req.body?.date,
      status: req.body?.status,
    });
    res.status(500).json({
      success: false,
      error: "Server error: " + error.message,
    });
  }
});

// @route   DELETE /api/attendance/:childId/:date
// @desc    Delete attendance record for a child on a specific date
// @access  Protected
router.delete("/:childId/:date", authMiddleware, attendanceValidation.delete, async (req, res) => {
  try {
    const { childId, date } = req.params;

    console.log("\n" + "=".repeat(50));
    console.log("🗑️ DELETE ATTENDANCE API CALLED");
    console.log("👶 Child ID:", childId);
    console.log("📅 Date:", date);
    console.log("👤 User:", req.user?.username || "UNKNOWN");
    console.log("🆕 FIXED VERSION - EXACT STRING MATCHING ONLY");
    console.log("=".repeat(50));

    if (!childId || !date) {
      return res.status(400).json({
        success: false,
        error: "Child ID and date are required",
      });
    }

    if (!isLeader(req.user)) {
      if (!req.user.assignedClass?._id || !await Child.exists({ _id: childId, class: req.user.assignedClass._id })) {
        return res.status(403).json({ success: false, error: 'الطفل خارج الفصل المخصص' });
      }
    }
    // Use exact string matching instead of date range
    const deleteQuery = {
      person: childId,
      date: date, // Exact string match for YYYY-MM-DD format
      type: "child",
    };

    console.log("🔍 Delete query (exact string match):");
    console.log("   Query:", JSON.stringify(deleteQuery));

    // Find and delete the attendance record using exact string matching
    const deletedRecord = await Attendance.findOneAndDelete(deleteQuery);

    if (!deletedRecord) {
      console.log("❌ No attendance record found to delete");
      console.log("   Child ID:", childId);
      console.log("   Date:", date);
      console.log("   Query used:", JSON.stringify(deleteQuery));

      return res.status(404).json({
        success: false,
        error: "لا يوجد تسجيل حضور لهذا الطفل في هذا التاريخ",
      });
    }

    // Log the deletion
    console.log(`🗑️ Attendance record deleted successfully:`);
    console.log(`   Child ID: ${childId}`);
    console.log(`   Date: ${date}`);
    console.log(`   Previous Status: ${deletedRecord.status}`);
    console.log(`   Record ID: ${deletedRecord._id}`);
    console.log(`   Deleted by: ${req.user.name} (${req.user._id})`);

    // 📋 AUDIT LOG: تسجيل عملية حذف الحضور
    // جلب بيانات الطفل للـ audit log
    const child = await Child.findById(childId).populate("class");
    const statusAr = deletedRecord.status === "present" ? "حاضر" : deletedRecord.status === "absent" ? "غائب" : "متأخر";
    await logAudit({
      action: "delete",
      collection: "attendance",
      documentId: deletedRecord._id,
      documentName: `${child?.name || "طفل"} - ${statusAr}`,
      user: req.user,
      classId: child?.class?._id,
      className: child?.class?.name || "",
      before: {
        childName: child?.name,
        date: date,
        status: statusAr,
      },
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      message: "تم مسح تسجيل الحضور بنجاح",
      data: {
        deletedRecord: {
          childId: deletedRecord.person,
          date: date,
          previousStatus: deletedRecord.status,
        },
      },
    });
  } catch (error) {
    console.error("Error deleting attendance:", error);
    res.status(500).json({
      success: false,
      error: "حدث خطأ في مسح تسجيل الحضور",
    });
  }
});

// @route   DELETE /api/attendance/delete-day
// @desc    Delete ALL attendance records for a specific date (for a class or all)
// @access  Protected
router.delete("/delete-day", authMiddleware, async (req, res) => {
  try {
    const { date, classId } = req.query;

    console.log("\n" + "=".repeat(50));
    console.log("🗑️🗑️🗑️ DELETE ENTIRE DAY ATTENDANCE API CALLED");
    console.log("📅 Date:", date);
    console.log("🏫 ClassId:", classId || "ALL CLASSES");
    console.log("👤 User:", req.user?.username || "UNKNOWN");
    console.log("🔐 Role:", req.user?.role || "UNKNOWN");
    console.log("⚠️ WARNING: THIS WILL PERMANENTLY DELETE RECORDS FROM DATABASE");
    console.log("=".repeat(50));

    if (!date) {
      return res.status(400).json({
        success: false,
        error: "التاريخ مطلوب",
      });
    }

    // Apply role-based filtering
    let targetClassId = classId;
    if (
      (req.user.role === "servant" || req.user.role === "classTeacher") &&
      req.user.assignedClass
    ) {
      // Servants and classTeachers can only delete their assigned class
      targetClassId = req.user.assignedClass._id.toString();
      console.log(
        "👤 Servant/ClassTeacher access - forced classId:",
        targetClassId
      );
    } else if (
      req.user.role !== "admin" &&
      req.user.role !== "serviceLeader" &&
      !req.user.assignedClass
    ) {
      console.log(
        "❌ Access denied for non-admin/non-serviceLeader without class"
      );
      return res.status(403).json({
        success: false,
        error: "غير مصرح لك بهذه العملية",
      });
    }

    // Build delete query
    let deleteQuery = {
      date: date, // Exact string match for YYYY-MM-DD format
      type: "child",
    };

    if (targetClassId) {
      // Need to get children in that class first
      console.log("🔍 Filtering by class:", targetClassId);
      const childrenInClass = await Child.find({ class: targetClassId });
      const childIds = childrenInClass.map((child) => child._id);
      console.log("👥 Found", childrenInClass.length, "children in class");
      
      if (childIds.length === 0) {
        return res.status(404).json({
          success: false,
          error: "لا توجد أطفال في هذا الفصل",
        });
      }
      
      deleteQuery.person = { $in: childIds };
    }

    console.log("🔍 Delete query:", JSON.stringify(deleteQuery));

    // Count records before deletion
    const countBeforeDelete = await Attendance.countDocuments(deleteQuery);
    console.log(`📊 Found ${countBeforeDelete} records to delete`);

    if (countBeforeDelete === 0) {
      return res.status(404).json({
        success: false,
        error: "لا توجد سجلات حضور لهذا التاريخ",
      });
    }

    // PERMANENTLY DELETE ALL MATCHING RECORDS FROM DATABASE
    const deleteResult = await Attendance.deleteMany(deleteQuery);

    console.log("=".repeat(50));
    console.log(`🗑️ PERMANENT DELETION COMPLETED:`);
    console.log(`   Date: ${date}`);
    console.log(`   Class: ${targetClassId || "ALL CLASSES"}`);
    console.log(`   Records deleted: ${deleteResult.deletedCount}`);
    console.log(`   Deleted by: ${req.user.name} (${req.user._id})`);
    console.log(`   User role: ${req.user.role}`);
    console.log("=".repeat(50));

    // 📋 AUDIT LOG: تسجيل عملية حذف حضور يوم كامل
    // جلب اسم الفصل لو موجود
    let className = "";
    if (targetClassId) {
      const classDoc = await require("../models/Class").findById(targetClassId);
      className = classDoc?.name || "";
    }
    await logAudit({
      action: "delete",
      collection: "attendance",
      documentId: req.user._id, // استخدام ID المستخدم لأن مفيش document واحد
      documentName: `حذف ${deleteResult.deletedCount} سجل حضور - ${date}`,
      user: req.user,
      classId: targetClassId || null,
      className: className,
      before: {
        date: date,
        deletedCount: deleteResult.deletedCount,
        className: className || "كل الفصول",
      },
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      message: `تم مسح ${deleteResult.deletedCount} سجل حضور من قاعدة البيانات بنجاح`,
      data: {
        date: date,
        classId: targetClassId || null,
        deletedCount: deleteResult.deletedCount,
        deletedBy: {
          id: req.user._id,
          name: req.user.name,
          role: req.user.role,
        },
      },
    });
  } catch (error) {
    console.error("❌ Error deleting day attendance:", error);
    res.status(500).json({
      success: false,
      error: "حدث خطأ في مسح سجلات الحضور",
    });
  }
});

router.post('/mark-all-present', authMiddleware, asyncHandler(async (req, res) => {
  const { successful, errors } = await saveBatch(req.user, req.body, true);
  res.status(errors.length ? 409 : 200).json({
    success: !errors.length, count: successful.length, successful,
    ...(errors.length && { error: 'تعذر حفظ بعض السجلات', errors }),
  });
}));

// @route   GET /api/attendance/recent-activity
// @desc    Get recent attendance activity (last 10 records regardless of date)
// @access  Protected
router.get("/recent-activity", authMiddleware, async (req, res) => {
  try {
    const { classId, limit = 10 } = req.query;

    console.log("\n" + "=".repeat(50));
    console.log("🔍 GET /recent-activity API CALLED");
    console.log("🏫 ClassId:", classId);
    console.log("📊 Limit:", limit);
    console.log("👤 User:", req.user?.username || "UNKNOWN");
    console.log("🔐 Role:", req.user?.role || "UNKNOWN");
    console.log("=".repeat(50));

    // Build query
    let query = { type: "child" };

    // Apply role-based filtering
    let targetClassId = classId;
    if (
      (req.user.role === "servant" || req.user.role === "classTeacher") &&
      req.user.assignedClass
    ) {
      // Servants and classTeachers can only see their assigned class
      targetClassId = req.user.assignedClass._id.toString();
      console.log(
        "👤 Servant/ClassTeacher access - forced classId:",
        targetClassId
      );
    } else if (
      req.user.role !== "admin" &&
      req.user.role !== "serviceLeader" &&
      !req.user.assignedClass
    ) {
      console.log(
        "❌ Access denied for non-admin/non-serviceLeader without class"
      );
      return res.status(403).json({
        success: false,
        error: "Access denied",
      });
    }

    if (targetClassId) {
      // Need to get children in that class first
      console.log("🔍 Filtering by class:", targetClassId);
      const childrenInClass = await Child.find({ class: targetClassId });
      const childIds = childrenInClass.map((child) => child._id);
      query.person = { $in: childIds };
      console.log("👶 Found children in class:", childIds.length);
    }

    console.log("🔍 Final query:", JSON.stringify(query));

    // Get recent attendance records, sorted by creation date (newest first)
    const attendanceRecords = await Attendance.find(query)
      .populate({
        path: "person",
        populate: {
          path: "class",
          select: "stage grade",
        },
      })
      .sort({ createdAt: -1 }) // Most recent first
      .limit(parseInt(limit));

    console.log("📊 Found attendance records:", attendanceRecords.length);

    res.json({
      success: true,
      data: attendanceRecords,
    });
  } catch (error) {
    console.error("❌ Error in recent-activity:", error);
    res.status(500).json({
      success: false,
      error: "Server error",
    });
  }
});

// @route   GET /api/attendance/recent-dates
// @desc    Get most recent attendance dates
// @access  Protected
router.get("/recent-dates", authMiddleware, async (req, res) => {
  try {
    const { limit = 10 } = req.query;

    console.log("🔍 GET /recent-dates API CALLED");
    console.log("📊 Limit:", limit);
    console.log("👤 User:", req.user?.username || "UNKNOWN");

    // Get distinct dates from attendance records, sorted descending
    const dates = await Attendance.distinct("date", { type: "child" });

    // Sort dates in descending order (newest first)
    const sortedDates = dates
      .map((date) => {
        if (typeof date === "string") {
          return date;
        } else if (date instanceof Date) {
          return date.toISOString().split("T")[0];
        } else {
          return new Date(date).toISOString().split("T")[0];
        }
      })
      .sort((a, b) => new Date(b) - new Date(a))
      .slice(0, parseInt(limit));

    console.log("📅 Found recent attendance dates:", sortedDates);

    res.json({
      success: true,
      data: sortedDates,
    });
  } catch (error) {
    console.error("❌ Error in recent-dates:", error);
    res.status(500).json({
      success: false,
      error: "Server error",
    });
  }
});

// @route   POST /api/attendance/batch
// @desc    Mark attendance for multiple children at once
// @access  Protected
router.post('/batch', attendanceLimiter, authMiddleware, asyncHandler(async (req, res) => {
  if (req.body.userId !== undefined && req.body.userId !== String(req.user._id)) {
    throw new AuthorizationError('تغيّر حساب تسجيل الحضور');
  }
  const { successful, errors } = await saveBatch(req.user, req.body);
  const summary = { total: req.body.attendanceData.length, successful: successful.length, failed: errors.length };
  res.json({ success: true, data: { successful, errors, summary } });
}));

// @route   GET /api/attendance/export/teacher
// @desc    Export all attendance records for teacher's class (present and absent)
// @access  Protected (Teacher)
router.get("/export/teacher", authMiddleware, async (req, res) => {
  try {
    const { fromDate, toDate } = req.query;
    const userId = req.user.userId || req.user.id || req.user._id;

    console.log("📄 Teacher attendance export request:", {
      userId,
      fromDate,
      toDate,
    });

    // التحقق من التواريخ
    if (!fromDate || !toDate) {
      return res.status(400).json({
        success: false,
        message: "يجب تحديد تاريخ البداية والنهاية",
      });
    }

    // جلب الفصل المخصص للمدرس
    const user = await User.findById(userId).populate("assignedClass");

    if (!user || !user.assignedClass) {
      return res.status(404).json({
        success: false,
        message: "لا يوجد فصل مخصص لهذا المدرس",
      });
    }

    console.log("👨‍🏫 Teacher class:", user.assignedClass.name);

    // جلب جميع سجلات الحضور في الفترة المحددة (حضور وغياب)
    const attendanceRecords = await Attendance.find({
      type: "child",
      date: {
        $gte: fromDate,
        $lte: toDate,
      },
      // بدون فلتر status - جلب كل السجلات
    })
      .populate({
        path: "person",
        match: { class: user.assignedClass._id }, // فقط أطفال فصل المدرس
        select: "name class",
        populate: {
          path: "class",
          select: "name",
        },
      })
      .sort({ date: 1 });

    // تصفية السجلات للتأكد من أن person ليس null (بعد populate)
    const filteredRecords = attendanceRecords.filter(
      (record) => record.person !== null
    );

    console.log(
      `📊 Found ${filteredRecords.length} attendance records for teacher's class`
    );
    console.log(`📊 Total attendance records before filter: ${attendanceRecords.length}`);
    console.log(`📊 Date range: ${fromDate} to ${toDate}`);
    console.log(`📊 Teacher class ID: ${user.assignedClass._id}`);
    
    // إحصائيات
    const absentCount = filteredRecords.filter(r => r.status === 'absent').length;
    const presentCount = filteredRecords.filter(r => r.status === 'present').length;
    console.log(`📊 Breakdown: ${presentCount} present, ${absentCount} absent`);

    // تحويل البيانات للشكل المطلوب
    const records = filteredRecords.map((record) => ({
      date: record.date,
      studentName: record.person.name,
      status: record.status,
      notes: record.notes || "",
    }));

    res.json({
      success: true,
      data: {
        className: user.assignedClass.name,
        records: records,
      },
    });
  } catch (error) {
    console.error("❌ Error exporting teacher attendance:", error);
    res.status(500).json({
      success: false,
      message: "فشل في جلب بيانات الغياب",
      error: error.message,
    });
  }
});

// @route   GET /api/attendance/export/admin
// @desc    Export all attendance records for any class (present and absent)
// @access  Protected (Admin/Service Minister)
router.get("/export/admin", authMiddleware, async (req, res) => {
  try {
    const { classId, fromDate, toDate } = req.query;
    const userId = req.user.userId || req.user.id || req.user._id;

    console.log("📄 Admin attendance export request:", {
      userId,
      classId,
      fromDate,
      toDate,
    });

    // التحقق من الصلاحيات
    const user = await User.findById(userId);

    if (
      !user ||
      (user.role !== "serviceLeader" &&
        user.role !== "admin" &&
        user.role !== "service_minister")
    ) {
      return res.status(403).json({
        success: false,
        message: "غير مصرح لك بهذه العملية",
      });
    }

    // التحقق من البيانات
    if (!classId || !fromDate || !toDate) {
      return res.status(400).json({
        success: false,
        message: "يجب تحديد الفصل وتاريخ البداية والنهاية",
      });
    }

    // جلب معلومات الفصل
    const Class = require("../models/Class");
    const classInfo = await Class.findById(classId);

    if (!classInfo) {
      return res.status(404).json({
        success: false,
        message: "الفصل غير موجود",
      });
    }

    console.log("🏫 Class:", classInfo.name);

    // جلب جميع سجلات الحضور في الفترة المحددة (حضور وغياب)
    const attendanceRecords = await Attendance.find({
      type: "child",
      date: {
        $gte: fromDate,
        $lte: toDate,
      },
      // بدون فلتر status - جلب كل السجلات
    })
      .populate({
        path: "person",
        match: { class: classId },
        select: "name class",
        populate: {
          path: "class",
          select: "name",
        },
      })
      .sort({ date: 1 });

    // تصفية السجلات للتأكد من أن person ليس null
    const filteredRecords = attendanceRecords.filter(
      (record) => record.person !== null
    );

    console.log(
      `📊 Found ${filteredRecords.length} attendance records for class`
    );
    console.log(`📊 Total attendance records before filter: ${attendanceRecords.length}`);
    console.log(`📊 Date range: ${fromDate} to ${toDate}`);
    console.log(`📊 Class ID: ${classId}`);
    
    // إحصائيات
    const absentCount = filteredRecords.filter(r => r.status === 'absent').length;
    const presentCount = filteredRecords.filter(r => r.status === 'present').length;
    console.log(`📊 Breakdown: ${presentCount} present, ${absentCount} absent`);

    // تحويل البيانات للشكل المطلوب
    const records = filteredRecords.map((record) => ({
      date: record.date,
      studentName: record.person.name,
      status: record.status,
      notes: record.notes || "",
    }));

    res.json({
      success: true,
      data: {
        className: classInfo.name,
        records: records,
      },
    });
  } catch (error) {
    console.error("❌ Error exporting admin attendance:", error);
    res.status(500).json({
      success: false,
      message: "فشل في جلب بيانات الغياب",
      error: error.message,
    });
  }
});

module.exports = router;
