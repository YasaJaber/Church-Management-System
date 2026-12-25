const express = require("express");
const router = express.Router();
const mongoose = require("mongoose");
const Attendance = require("../models/Attendance");
const Child = require("../models/Child");
const Class = require("../models/Class");
const User = require("../models/User");
const GiftDelivery = require("../models/GiftDelivery");
const { authMiddleware } = require("../middleware/auth");

const { asyncHandler } = require('../middleware/errorHandler');
const { classScope, cairoDate } = require('../utils/childQueries');
const { classCycle } = require('../utils/attendanceCycle');
const { summary, churchStats } = require('../utils/attendanceSummary');

router.get('/summary', authMiddleware, asyncHandler(async (req, res) => {
  res.json({ success: true, data: await summary(req.user, req.query) });
}));

router.get('/church', authMiddleware, asyncHandler(async (req, res) => {
  res.json({ success: true, data: await churchStats(req.user) });
}));

// @route   GET /api/statistics/attendance-overview
// @desc    Get attendance overview for the last 30 days
// @access  Protected
router.get("/attendance-overview", authMiddleware, async (req, res) => {
  try {
    console.log("📊 Fetching attendance overview");

    const { days = 30 } = req.query;
    const daysBack = parseInt(days);

    // Calculate date range
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - daysBack);

    const startDateStr = startDate.toISOString().split("T")[0];
    const endDateStr = endDate.toISOString().split("T")[0];

    console.log(`📅 Date range: ${startDateStr} to ${endDateStr}`);

    // Role-based filtering
    let filterQuery = {};
    if (req.user.role === "classTeacher" || req.user.role === "servant") {
      if (req.user.assignedClass) {
        filterQuery.class = req.user.assignedClass;
      } else {
        return res.status(403).json({
          success: false,
          error: "لا توجد فصل مخصص لك",
        });
      }
    }

    // Get attendance data for the period
    const attendanceData = await Attendance.find({
      date: { $gte: startDateStr, $lte: endDateStr },
      type: "child",
      ...filterQuery,
    })
      .populate("person", "name")
      .populate("class", "name");

    // Group by date
    const dailyStats = {};
    attendanceData.forEach((record) => {
      const date = record.date;
      if (!dailyStats[date]) {
        dailyStats[date] = { present: 0, absent: 0, total: 0 };
      }
      dailyStats[date][record.status]++;
      dailyStats[date].total++;
    });

    // Convert to array and calculate rates
    const dailyArray = Object.keys(dailyStats)
      .map((date) => ({
        date,
        present: dailyStats[date].present,
        absent: dailyStats[date].absent,
        total: dailyStats[date].total,
        rate:
          dailyStats[date].total > 0
            ? Math.round(
                (dailyStats[date].present / dailyStats[date].total) * 100
              )
            : 0,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    // Calculate overall statistics
    const totalRecords = attendanceData.length;
    const totalPresent = attendanceData.filter(
      (r) => r.status === "present"
    ).length;
    const overallRate =
      totalRecords > 0 ? Math.round((totalPresent / totalRecords) * 100) : 0;

    console.log(
      `✅ Processed ${totalRecords} attendance records over ${daysBack} days`
    );

    res.json({
      success: true,
      data: {
        period: {
          startDate: startDateStr,
          endDate: endDateStr,
          days: daysBack,
        },
        daily: dailyArray,
        summary: {
          totalRecords,
          totalPresent,
          totalAbsent: totalRecords - totalPresent,
          overallRate,
          daysWithData: dailyArray.length,
        },
      },
    });
  } catch (error) {
    console.error("❌ Error fetching attendance overview:", error);
    res.status(500).json({
      success: false,
      error: "خطأ في استرجاع ملخص الحضور",
      details: error.message,
    });
  }
});

// @route   GET /api/statistics/children-by-class
// @desc    Get children count by class
// @access  Protected
router.get("/children-by-class", authMiddleware, async (req, res) => {
  try {
    console.log("📊 Fetching children count by class");

    // Role-based filtering
    let classFilter = {};
    if (req.user.role === "classTeacher" || req.user.role === "servant") {
      if (req.user.assignedClass) {
        classFilter._id = req.user.assignedClass;
      } else {
        return res.status(403).json({
          success: false,
          error: "لا توجد فصل مخصص لك",
        });
      }
    }

    // Get all classes with children count
    const classes = await Class.find(classFilter).select(
      "name category stage grade"
    );

    const counts = await Child.aggregate([
      { $match: { class: { $in: classes.map(c => c._id) } } },
      { $group: {
        _id: '$class',
        activeChildren: { $sum: { $cond: ['$isActive', 1, 0] } },
        inactiveChildren: { $sum: { $cond: ['$isActive', 0, 1] } },
      } },
    ]);
    const byClass = new Map(counts.map(row => [String(row._id), row]));
    const classStats = [];
    for (const classItem of classes) {
      const { activeChildren = 0, inactiveChildren = 0 } = byClass.get(String(classItem._id)) || {};
      classStats.push({
        classId: classItem._id,
        name: classItem.name,
        category: classItem.category,
        stage: classItem.stage,
        grade: classItem.grade,
        activeChildren,
        inactiveChildren,
        totalChildren: activeChildren + inactiveChildren,
      });
    }

    // Sort by total children descending
    classStats.sort((a, b) => b.totalChildren - a.totalChildren);

    console.log(`✅ Processed ${classStats.length} classes`);

    res.json({
      success: true,
      data: classStats,
      summary: {
        totalClasses: classStats.length,
        totalActiveChildren: classStats.reduce(
          (sum, c) => sum + c.activeChildren,
          0
        ),
        totalInactiveChildren: classStats.reduce(
          (sum, c) => sum + c.inactiveChildren,
          0
        ),
        grandTotal: classStats.reduce((sum, c) => sum + c.totalChildren, 0),
      },
    });
  } catch (error) {
    console.error("❌ Error fetching children by class:", error);
    res.status(500).json({
      success: false,
      error: "خطأ في استرجاع إحصائيات الأطفال حسب الفصل",
      details: error.message,
    });
  }
});

// @route   GET /api/statistics/consecutive-attendance-by-classes
// @desc    Get consecutive attendance statistics grouped by classes (OPTIMIZED with Aggregation)
// @access  Protected
router.get(
  "/consecutive-attendance-by-classes",
  authMiddleware,
  async (req, res) => {
    try {
      console.log("📊 Fetching consecutive attendance statistics by classes (OPTIMIZED)");
      console.log("👤 User role:", req.user.role);
      console.log("📚 User assigned class:", req.user.assignedClass);

      const startTime = Date.now();
      const { classId, minDays = 4 } = req.query; // Changed default from 3 to 4

      const classFilterId = classScope(req.user, classId);

      // ============================================
      // OPTIMIZED: Single Aggregation Pipeline
      // ============================================
      console.log("🚀 Starting optimized aggregation pipeline...");
      console.log("🔍 Class filter:", classFilterId ? classFilterId.toString() : 'ALL CLASSES');
      
      const childrenWithData = await Child.aggregate([
        // Stage 1: Match active children in allowed classes
        {
          $match: {
            isActive: true,
            ...(classFilterId ? { class: classFilterId } : {})
          }
        },
        
        // Stage 2: Lookup attendance records (sorted by date desc)
        {
          $lookup: {
            from: 'attendances',
            let: { childId: '$_id' },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      { $eq: ['$person', '$$childId'] },
                      { $eq: ['$type', 'child'] }
                    ]
                  }
                }
              },
              { $sort: { date: -1 } }
            ],
            as: 'attendanceRecords'
          }
        },
        
        // Stage 3: Lookup last gift delivery
        {
          $lookup: {
            from: 'giftdeliveries',
            let: { childId: '$_id' },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      { $eq: ['$child', '$$childId'] },
                      { $eq: ['$isActive', true] }
                    ]
                  }
                }
              },
              { $sort: { deliveryDate: -1 } },
              { $limit: 4 }
            ],
            as: 'gifts'
          }
        },
        
        // Stage 4: Lookup class information
        {
          $lookup: {
            from: 'classes',
            localField: 'class',
            foreignField: '_id',
            as: 'classInfo'
          }
        },
        
        // Stage 5: Project only needed fields
        {
          $project: {
            _id: 1,
            name: 1,
            class: 1,
            image: 1,
            thumbnail: 1,
            optimizedImage: 1,
            attendanceRecords: 1,
            lastGift: { $arrayElemAt: ['$gifts', 0] },
            gifts: 1,
            classInfo: { $arrayElemAt: ['$classInfo', 0] }
          }
        }
      ]);

      console.log(`✅ Aggregation completed in ${Date.now() - startTime}ms`);
      console.log(`📊 Fetched ${childrenWithData.length} children with all data`);
      
      // Debug: Show which classes we're processing
      const uniqueClasses = [...new Set(childrenWithData.map(c => c.class?.toString()))];
      console.log(`📚 Processing ${uniqueClasses.length} unique class(es):`, uniqueClasses);

      // ============================================
      // Calculate attendance for LAST 4 FRIDAYS (Calendar Dates)
      // (Check attendance in specific last 4 Fridays only)
      // ============================================
      
      // DEBUG: Check if we have any children
      console.log(`🔍 Processing ${childrenWithData.length} children for class ${classFilterId || 'ALL'}`);

      // Find the most recent attendance date across ALL children to use as reference
      // This handles scenarios where server time (2024) differs from data time (2025)
      let maxDateStr = new Date().toISOString().split('T')[0];
      let recordsFound = 0;
      
      for (const childData of childrenWithData) {
        if (childData.attendanceRecords && childData.attendanceRecords.length > 0) {
          recordsFound += childData.attendanceRecords.length;
          const latestRecord = childData.attendanceRecords[0]; // Already sorted desc
          if (latestRecord.date > maxDateStr) {
            maxDateStr = latestRecord.date;
          }
        }
      }
      
      console.log(`📊 Found ${recordsFound} total attendance records`);
      console.log(`📅 Reference Date (Latest Data): ${maxDateStr}`);

      // Helper function to get last N Fridays based on a reference date
      const getLastFridays = (count, referenceDateStr) => {
        const fridays = [];
        const refDate = new Date(referenceDateStr);
        let current = new Date(refDate);
        
        // Find last Friday (including today if it is Friday)
        while (current.getDay() !== 5) {
          current.setDate(current.getDate() - 1);
        }
        
        // Get last 'count' Fridays
        for (let i = 0; i < count; i++) {
          fridays.push(current.toISOString().split('T')[0]);
          current.setDate(current.getDate() - 7);
        }
        
        return fridays; // Most recent first
      };

      const last4Fridays = getLastFridays(4, maxDateStr);
      console.log("📅 Last 4 Fridays calculated:", last4Fridays);
      
      const classesMap = new Map(); // Group by class
      let childrenWithResets = 0;

      for (const childData of childrenWithData) {
        const attendanceRecords = childData.attendanceRecords || [];
        
        // Get last gift date (reset marker)
        const lastGiftDate = childData.lastGift
          ? new Date(childData.lastGift.deliveryDate).toISOString().split("T")[0]
          : null;
        
        if (lastGiftDate) {
          childrenWithResets++;
        }
        
        // Create a map of dates to attendance status for quick lookup
        const attendanceMap = new Map();
        attendanceRecords.forEach(record => {
          attendanceMap.set(record.date, record.status);
        });

        // Check attendance in last 4 Fridays ONLY (but after reset date if exists)
        const fridaysAfterReset = last4Fridays.filter(friday => {
          return !lastGiftDate || friday > lastGiftDate;
        });
        
        // Count consecutive attendance from most recent Friday
        let consecutivePresent = 0;
        
        for (const friday of fridaysAfterReset) {
          const status = attendanceMap.get(friday);
          
          if (status === "present") {
            consecutivePresent++;
          } else {
            // إذا غاب أو لم يسجل، نوقف العد
            break;
          }
        }

        // Only include children who:
        // 1. Have at least 4 Fridays to check (after reset)
        // 2. Were present in ALL 4 Fridays consecutively
        if (fridaysAfterReset.length >= 4 && consecutivePresent >= parseInt(minDays)) {
          const classId = childData.class.toString();
          const className = childData.classInfo?.name || 'Unknown';

          if (!classesMap.has(classId)) {
            classesMap.set(classId, {
              classId: childData.class,
              className: className,
              children: []
            });
          }

          classesMap.get(classId).children.push({
            childId: childData._id,
            name: childData.name,
            image: childData.image || null,
            thumbnail: childData.thumbnail || null,
            optimizedImage: childData.optimizedImage || null,
            consecutiveWeeks: consecutivePresent,  // Number of consecutive Fridays attended
            totalWeeksChecked: fridaysAfterReset.length,  // How many Fridays we checked
            attendanceRate: Math.round((consecutivePresent / fridaysAfterReset.length) * 100), // Percentage
            lastResetDate: lastGiftDate || 'none'  // For debugging
          });
        }
      }

      // Convert map to array and sort
      const classesData = Array.from(classesMap.values());

      // Where each class stands in the cycle that starts at its last reset.
      const classGroups = new Map();
      for (const childData of childrenWithData) {
        const key = childData.class.toString();
        if (!classGroups.has(key)) {
          classGroups.set(key, { className: childData.classInfo?.name || 'غير محدد', children: [] });
        }
        classGroups.get(key).children.push({
          records: childData.attendanceRecords || [],
          gifts: (childData.gifts || []).map(gift => ({
            date: cairoDate(gift.deliveryDate),
            weeks: gift.consecutiveWeeksEarned || 0,
          })),
        });
      }
      const cycles = [...classGroups].map(([classId, group]) => {
        const newest = dates => dates.filter(Boolean).sort().pop() || null;
        const markerDates = group.children.flatMap(child => child.gifts.map(gift => gift.date));
        // Only a real reset (zero weeks earned) starts a class cycle; a gift closes one child's.
        const resetDates = group.children.flatMap(child =>
          child.gifts.filter(gift => !gift.weeks).map(gift => gift.date));
        const resetDate = newest(markerDates);
        const previousResetDate = newest(resetDates.filter(date => date < resetDate));
        return {
          classId,
          className: group.className,
          totalChildren: group.children.length,
          ...classCycle({ children: group.children, resetDate, previousResetDate, today: cairoDate() }),
        };
      }).sort((a, b) => a.className.localeCompare(b.className, 'ar'));

      // Sort children in each class by consecutive weeks desc
      classesData.forEach(classData => {
        classData.children.sort((a, b) => b.consecutiveWeeks - a.consecutiveWeeks);
      });

      // Sort classes by number of consecutive children desc
      classesData.sort((a, b) => b.children.length - a.children.length);

      const totalTime = Date.now() - startTime;
      console.log(`✅ Total processing time: ${totalTime}ms`);
      console.log(`✅ Found ${classesData.length} classes with consecutive attendance data`);
      console.log(`🔄 Children with reset markers: ${childrenWithResets}/${childrenWithData.length}`);
      
      // Debug: Show detailed breakdown by class
      console.log('\n📊 DETAILED BREAKDOWN:');
      classesData.forEach(classData => {
        console.log(`   📚 ${classData.className} (${classData.classId}): ${classData.children.length} children`);
        classData.children.forEach(child => {
          console.log(`      - ${child.name}: ${child.consecutiveWeeks}/4 weeks (${child.attendanceRate}%)`);
        });
      });
      console.log('');

      res.json({
        success: true,
        data: classesData,
        cycles,
        summary: {
          totalClasses: classesData.length,
          minDays: parseInt(minDays),
          totalConsecutiveChildren: classesData.reduce(
            (sum, cls) => sum + cls.children.length,
            0
          ),
        },
        performance: {
          processingTimeMs: totalTime,
          optimized: true
        }
      });
    } catch (error) {
      if (error.isOperational) return res.status(error.statusCode).json({ success: false, error: error.message });
      console.error(
        "❌ Error fetching consecutive attendance by classes:",
        error
      );
      res.status(500).json({
        success: false,
        error: "خطأ في استرجاع إحصائيات الحضور المتتالي بالفصول",
      });
    }
  }
);

// @route   GET /api/statistics/child/:childId
// @desc    Get individual child statistics
// @access  Protected
router.get("/child/:childId", authMiddleware, async (req, res) => {
  try {
    const { childId } = req.params;
    console.log("📊 Fetching individual child statistics for:", childId);

    // Get child information
    const child = await Child.findById(childId).populate(
      "class",
      "name category"
    );

    if (!child) {
      return res.status(404).json({
        success: false,
        error: "الطفل غير موجود",
      });
    }

    // Get attendance records for this child
    const attendanceRecords = await Attendance.find({
      person: childId,
      type: "child",
    }).sort({ date: -1 });

    // Calculate statistics
    const totalRecords = attendanceRecords.length;
    const presentCount = attendanceRecords.filter(
      (record) => record.status === "present"
    ).length;
    const absentCount = attendanceRecords.filter(
      (record) => record.status === "absent"
    ).length;
    const attendanceRate =
      totalRecords > 0 ? Math.round((presentCount / totalRecords) * 100) : 0;

    // Calculate consecutive attendance
    let consecutiveAttendance = 0;
    for (const record of attendanceRecords) {
      if (record.status === "present") {
        consecutiveAttendance++;
      } else {
        break;
      }
    }

    // Get recent attendance (last 10 records)
    const recentAttendance = attendanceRecords.slice(0, 10).map((record) => ({
      date: record.date,
      status: record.status,
      notes: record.notes || "",
    }));

    // Calculate monthly statistics (last 3 months)
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
    const threeMonthsAgoStr = threeMonthsAgo.toISOString().split("T")[0];

    const recentRecords = attendanceRecords.filter(
      (record) => record.date >= threeMonthsAgoStr
    );
    const recentPresent = recentRecords.filter(
      (record) => record.status === "present"
    ).length;
    const recentTotal = recentRecords.length;
    const recentAttendanceRate =
      recentTotal > 0 ? Math.round((recentPresent / recentTotal) * 100) : 0;

    const response = {
      success: true,
      data: {
        child: {
          _id: child._id,
          name: child.name,
          class: child.class,
          parentName: child.parentName || "",
          phone: child.phone || "",
          notes: child.notes || "",
        },
        summary: {
          totalRecords: totalRecords,
          presentCount,
          absentCount,
          attendanceRate,
          currentStreak: consecutiveAttendance,
          maxStreak: consecutiveAttendance, // For now, use same as current
          recentAttendanceRate, // Last 3 months
          lastAttendance:
            attendanceRecords.length > 0 ? attendanceRecords[0].date : null,
        },
        recentAttendance,
      },
    };

    console.log(`✅ Child statistics fetched for: ${child.name}`);
    res.json(response);
  } catch (error) {
    console.error("❌ Error fetching child statistics:", error);
    res.status(500).json({
      success: false,
      error: "خطأ في استرجاع إحصائيات الطفل",
      details: error.message,
    });
  }
});

// @route   POST /api/statistics/reset-consecutive-attendance
// @desc    Reset consecutive attendance for a class (add reset marker for all children)
// @access  Protected (Admin, Service Leader, Class Teacher)
router.post(
  "/reset-consecutive-attendance",
  authMiddleware,
  async (req, res) => {
    try {
      console.log("\n" + "=".repeat(60));
      console.log("🔄 Resetting consecutive attendance");
      console.log("👤 User:", req.user.name);
      console.log("🔐 Role:", req.user.role);
      console.log("=".repeat(60));

      const { classId, resetAll, resetDate } = req.body;

      const dateOnlyPattern = /^\d{4}-\d{2}-\d{2}$/;
      const resetDateStr =
        typeof resetDate === "string" && dateOnlyPattern.test(resetDate)
          ? resetDate
          : new Date().toISOString().split("T")[0];
      const resetDateValue = new Date(`${resetDateStr}T12:00:00.000Z`);
      const resetDayStart = new Date(`${resetDateStr}T00:00:00.000Z`);
      const resetDayEnd = new Date(`${resetDateStr}T23:59:59.999Z`);

      if (Number.isNaN(resetDateValue.getTime())) {
        return res.status(400).json({
          success: false,
          error: "تاريخ إعادة التعيين غير صحيح",
        });
      }

      // Determine which class(es) to reset
      let targetClassIds = [];
      let resetScope = "class";

      if (req.user.role === "admin" || req.user.role === "serviceLeader") {
        // Admin/Service Leader can reset any class or ALL classes
        if (resetAll && !classId) {
          // Reset ALL classes
          console.log("🔥 RESET ALL CLASSES requested");
          const allClasses = await Class.find({});
          targetClassIds = allClasses.map(c => c._id);
          resetScope = "all";
        } else if (classId) {
          // Reset specific class
          targetClassIds = [classId];
          resetScope = "single";
        } else {
          return res.status(400).json({
            success: false,
            error: "يرجى تحديد الفصل المراد إعادة تعيينه أو تفعيل إعادة التعيين للكل",
          });
        }
      } else if (
        req.user.role === "classTeacher" ||
        req.user.role === "servant"
      ) {
        // Class teacher can only reset their own class
        if (!req.user.assignedClass) {
          return res.status(403).json({
            success: false,
            error: "لم يتم تعيين فصل لك",
          });
        }
        targetClassIds = [req.user.assignedClass._id || req.user.assignedClass];
        resetScope = "single";
      } else {
        return res.status(403).json({
          success: false,
          error: "ليس لديك صلاحية لإعادة تعيين المواظبة",
        });
      }

      console.log(`📊 Reset scope: ${resetScope}`);
      console.log(`📚 Target class(es): ${targetClassIds.length} class(es)`);

      // Get all children in the target class(es)
      const children = await Child.find({
        class: { $in: targetClassIds },
        isActive: true,
      });

      console.log(`👶 Found ${children.length} children across ${targetClassIds.length} class(es)`);

      // Create gift delivery records for all children as reset markers
      // This doesn't affect attendance records at all - just acts as a cutoff point
      const giftRecords = [];

      for (const child of children) {
        // Check if already has a reset marker on the selected date
        const existingGift = await GiftDelivery.findOne({
          child: child._id,
          consecutiveWeeksEarned: 0,
          isActive: true,
          deliveryDate: {
            $gte: resetDayStart,
            $lt: resetDayEnd,
          },
        });

        if (!existingGift) {
          giftRecords.push({
            child: child._id,
            deliveredBy: req.user.userId || req.user._id,
            consecutiveWeeksEarned: 0, // Reset marker, not actual gift
            giftType: "إعادة تعيين عداد المواظبة",
            notes: `إعادة تعيين جماعي بتاريخ ${resetDateStr} بواسطة ${req.user.name}`,
            deliveryDate: resetDateValue,
            isActive: true,
          });
        }
      }

      if (giftRecords.length > 0) {
        await GiftDelivery.insertMany(giftRecords);
        console.log(
          `✅ Reset ${giftRecords.length} children's consecutive attendance (via gift records)`
        );
      }

      // Build response message based on scope
      let message;
      let responseData;

      if (resetScope === "all") {
        // Reset all classes
        message = `تم إعادة تعيين المواظبة لـ ${children.length} طفل في ${targetClassIds.length} فصل (بدون تأثير على سجل الحضور)`;
        responseData = {
          resetScope: "all",
          classesCount: targetClassIds.length,
          childrenCount: children.length,
          resetCount: giftRecords.length,
          date: resetDateStr,
        };
      } else {
        // Reset single class
        const classData = await Class.findById(targetClassIds[0]);
        message = `تم إعادة تعيين المواظبة لـ ${children.length} طفل في فصل ${classData.name} (بدون تأثير على سجل الحضور)`;
        responseData = {
          resetScope: "single",
          classId: targetClassIds[0],
          className: classData.name,
          childrenCount: children.length,
          resetCount: giftRecords.length,
          date: resetDateStr,
        };
      }

      console.log(`✅ Success: ${message}`);

      res.json({
        success: true,
        message: message,
        data: responseData,
      });
    } catch (error) {
      console.error("❌ Error resetting consecutive attendance:", error);
      res.status(500).json({
        success: false,
        error: "خطأ في إعادة تعيين المواظبة",
        details: error.message,
      });
    }
  }
);

// @route   POST /api/statistics/deliver-gift
// @desc    Mark gift as delivered and reset child's consecutive attendance
// @access  Protected (Admin, Service Leader, Class Teacher)
router.post("/deliver-gift", authMiddleware, async (req, res) => {
  try {
    console.log("\n" + "=".repeat(60));
    console.log("🎁 Delivering gift");
    console.log("👤 User:", req.user.name);
    console.log("🔐 Role:", req.user.role);
    console.log("=".repeat(60));

    const { childId } = req.body;

    if (!childId) {
      return res.status(400).json({
        success: false,
        error: "يرجى تحديد الطفل",
      });
    }

    // Get child info
    const child = await Child.findById(childId).populate("class", "name");

    if (!child) {
      return res.status(404).json({
        success: false,
        error: "الطفل غير موجود",
      });
    }

    console.log(`👶 Child: ${child.name}`);
    console.log(`📚 Class: ${child.class?.name}`);

    // Check permissions
    if (req.user.role === "classTeacher" || req.user.role === "servant") {
      // Verify the child belongs to their class
      const assignedClassId =
        req.user.assignedClass?._id || req.user.assignedClass;
      if (
        !assignedClassId ||
        child.class?._id?.toString() !== assignedClassId.toString()
      ) {
        return res.status(403).json({
          success: false,
          error: "لا يمكنك تسليم هدية لطفل من فصل آخر",
        });
      }
    }

    // Calculate consecutive weeks
    const attendanceRecords = await Attendance.find({
      person: child._id,
      type: "child",
    }).sort({ date: -1 });

    let consecutiveCount = 0;
    for (const record of attendanceRecords) {
      if (record.status === "present") {
        consecutiveCount++;
      } else if (record.status === "absent" || record.status === "reset") {
        break;
      }
    }

    console.log(`📊 Consecutive weeks: ${consecutiveCount}`);

    // Check if already delivered gift recently
    const recentGift = await GiftDelivery.findOne({
      child: childId,
      deliveryDate: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }, // Last 7 days
    });

    if (recentGift) {
      return res.status(400).json({
        success: false,
        error: "تم تسليم هدية لهذا الطفل مؤخراً",
      });
    }

    // Create gift delivery record
    const giftDelivery = await GiftDelivery.create({
      child: childId,
      deliveredBy: req.user.userId || req.user._id,
      consecutiveWeeksEarned: consecutiveCount,
      giftType: `مواظبة ${consecutiveCount} أسبوع`,
      notes: `تم التسليم بواسطة ${req.user.name}`,
    });

    console.log(`✅ Gift delivery recorded: ${giftDelivery._id}`);
    console.log(
      `🎯 The gift delivery record will act as reset point - no attendance record needed`
    );
    // Note: The gift delivery date will be used as the reset point when calculating consecutive attendance

    res.json({
      success: true,
      message: `تم تسليم الهدية لـ ${child.name} وإعادة تعيين العداد`,
      data: {
        childId: child._id,
        childName: child.name,
        consecutiveWeeks: consecutiveCount,
        deliveryDate: giftDelivery.deliveryDate,
        deliveredBy: req.user.name,
      },
    });
  } catch (error) {
    console.error("❌ Error delivering gift:", error);
    res.status(500).json({
      success: false,
      error: "خطأ في تسليم الهدية",
      details: error.message,
    });
  }
});

module.exports = router;
