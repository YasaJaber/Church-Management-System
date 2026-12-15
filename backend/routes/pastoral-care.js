const express = require("express");
const Child = require("../models/Child");
const Attendance = require("../models/Attendance");
const PastoralCare = require("../models/PastoralCare");
const { authMiddleware } = require("../middleware/auth");

const router = express.Router();

// Dates are stored as ISO calendar strings. Use the latest matching key, not the full history.
async function getMostRecentAttendanceDate(childrenIds) {
  const record = await Attendance.findOne({ type: 'child', person: { $in: childrenIds } })
    .select('date -_id').sort({ date: -1 }).lean();
  return record?.date || null;
}

// @route   GET /api/pastoral-care/absent-children
// @desc    Get children who were absent on the most recent attendance date
// @access  Protected (Role-based: Admin sees all, Servants see their class only)
router.get("/absent-children", authMiddleware, async (req, res) => {
  try {
    console.log("\n" + "=".repeat(50));
    console.log("🔍 GET /pastoral-care/absent-children API CALLED");
    console.log("👤 User:", req.user?.username || "UNKNOWN");
    console.log("🔐 Role:", req.user?.role || "UNKNOWN");
    console.log("🏫 Assigned Class:", req.user?.assignedClass || "NONE");
    console.log("=".repeat(50));

    // Build children query based on user role
    let childrenQuery = { isActive: true };
    if (req.user.role === "admin" || req.user.role === "serviceLeader") {
      // Admin and Service Leader see all children
      console.log(`👑 ${req.user.role} access - showing all absent children`);
    } else if ((req.user.role === "servant" || req.user.role === "classTeacher") && req.user.assignedClass) {
      // Servant/ClassTeacher sees only their assigned class
      childrenQuery.class = req.user.assignedClass._id;
      console.log("👤 Servant/ClassTeacher access - filtering by class:", req.user.assignedClass._id);
    } else {
      console.log("❌ Access denied - invalid role or no assigned class");
      return res.status(403).json({
        success: false,
        error: "Access denied. You don't have permission to view pastoral care data.",
      });
    }

    const ids = await Child.distinct('_id', childrenQuery);
    const mostRecentAttendanceDate = ids.length ? await getMostRecentAttendanceDate(ids) : null;
    if (!mostRecentAttendanceDate) {
      return res.json({ success: true, data: [], date: '', totalAbsent: 0, totalChildren: ids.length });
    }
    const absentIds = await Attendance.distinct('person', {
      date: mostRecentAttendanceDate, type: 'child', status: 'absent', person: { $in: ids },
    });
    const absentChildren = await Child.find({ ...childrenQuery, _id: { $in: absentIds } })
      .select('name phone parentPhone parent1_phone parent2_phone parentName image class')
      .populate('class', 'name stage grade');

    // If no children were marked as absent, return empty list
    if (absentChildren.length === 0) {
      return res.json({
        success: true,
        data: [],
        date: mostRecentAttendanceDate,
        totalAbsent: 0,
        totalChildren: ids.length,
        message: "No children were explicitly marked as absent on the most recent attendance date"
      });
    }

    const records = await PastoralCare.find({ child: { $in: absentIds }, absentDate: mostRecentAttendanceDate }).lean();
    const removed = new Set(records.filter(r => !r.isActive).map(r => String(r.child)));
    const byChild = new Map(records.map(r => [String(r.child), r]));
    const finalAbsentChildren = absentChildren.filter(child => !removed.has(child.id));

    // If no children need pastoral care, return empty list
    if (finalAbsentChildren.length === 0) {
      return res.json({
        success: true,
        data: [],
        date: mostRecentAttendanceDate,
        totalAbsent: 0,
        totalChildren: ids.length,
        message: "All absent children have already been contacted"
      });
    }

    // Create response data with pastoral care status
    const responseData = finalAbsentChildren.map(child => {
      const pastoralRecord = byChild.get(child.id);
      return {
        _id: child._id,
        name: child.name,
        phone: child.phone || child.parentPhone || child.parent1_phone || child.parent2_phone || null,
        parentName: child.parentName || child.name,
        className: child.class ? child.class.name : "غير محدد",
        class: child.class ? {
          _id: child.class._id,
          name: child.class.name || `${child.class.stage} - ${child.class.grade}`,
          stage: child.class.stage,
          grade: child.class.grade
        } : null,
        // Image fields
        image: child.image || null,
        thumbnail: child.thumbnail || null,
        optimizedImage: child.optimizedImage || null,
        pastoralCareId: pastoralRecord ? pastoralRecord._id : null,
        hasBeenCalled: pastoralRecord ? pastoralRecord.hasBeenCalled : false,
        calledBy: pastoralRecord ? pastoralRecord.calledBy : null,
        calledAt: pastoralRecord ? pastoralRecord.calledAt : null,
        lastAbsentDate: mostRecentAttendanceDate,
        notes: pastoralRecord ? pastoralRecord.notes : "",
        addedDate: pastoralRecord ? pastoralRecord.createdAt : null
      };
    });

    res.json({
      success: true,
      data: responseData,
      date: mostRecentAttendanceDate,
      totalAbsent: finalAbsentChildren.length,
      totalChildren: ids.length,
      message: `Found ${finalAbsentChildren.length} children who were marked as absent on ${mostRecentAttendanceDate}`
    });

  } catch (error) {
    console.error("❌ Error in pastoral care API:", error);
    res.status(500).json({
      success: false,
      error: "Server error while fetching pastoral care data",
      details: error.message
    });
  }
});

// @route   DELETE /api/pastoral-care/remove-child/:childId
// @desc    Remove a child from pastoral care list (mark as contacted/followed up)
// @access  Protected
router.delete("/remove-child/:childId", authMiddleware, async (req, res) => {
  try {
    const { childId } = req.params;
    const { reason } = req.body; // Optional reason for removal

    console.log(`🗑️ Removing child ${childId} from pastoral care`);
    console.log(`📝 Reason: ${reason || "No reason provided"}`);
    console.log(`👤 Removed by: ${req.user.name} (${req.user._id})`);

    // Get the child to determine the most recent attendance date
    const child = await Child.findById(childId).populate("class");
    if (!child) {
      return res.status(404).json({
        success: false,
        error: "Child not found"
      });
    }

    // Get the most recent attendance date for this child
    const mostRecentAttendanceDate = await getMostRecentAttendanceDate([childId]);
    
    if (!mostRecentAttendanceDate) {
      return res.status(404).json({
        success: false,
        error: "No attendance records found for this child"
      });
    }

    console.log(`📅 Most recent attendance date for this child: ${mostRecentAttendanceDate}`);

    // Check if there's an existing pastoral care record for this child
    let pastoralCareRecord = await PastoralCare.findOne({
      child: childId,
      absentDate: mostRecentAttendanceDate,
      isActive: true
    }).populate({
      path: "child",
      populate: { path: "class" }
    });

    // If no record exists, create one to track the follow-up
    if (!pastoralCareRecord) {
      console.log(`📝 No existing record found, creating new one for tracking follow-up`);
      
      // Check permissions (we already have the child object)
      if (req.user.role !== "admin" && req.user.role !== "serviceLeader") {
        if (!req.user.assignedClass || 
            child.class._id.toString() !== req.user.assignedClass._id.toString()) {
          return res.status(403).json({
            success: false,
            error: "Access denied. You can only manage pastoral care for your assigned class."
          });
        }
      }

      // Create new record and immediately mark as resolved
      pastoralCareRecord = new PastoralCare({
        child: childId,
        absentDate: mostRecentAttendanceDate,
        addedBy: req.user._id,
        notes: `تم إنشاء السجل للمتابعة - ${reason || "تم الاتصال"}`,
        isActive: false,
        removedBy: req.user._id,
        removedDate: new Date(),
        removalReason: "contacted"
      });
      
      await pastoralCareRecord.save();
      
      return res.json({
        success: true,
        message: "Child removed from pastoral care list",
        data: {
          childId: childId,
          action: "removed",
          reason: reason || "contacted",
          removedBy: req.user.name,
          removedAt: new Date()
        }
      });
    }

    // If record exists, check permissions
    if (req.user.role !== "admin" && req.user.role !== "serviceLeader") {
      if (!req.user.assignedClass || 
          pastoralCareRecord.child.class._id.toString() !== req.user.assignedClass._id.toString()) {
        return res.status(403).json({
          success: false,
          error: "Access denied. You can only manage pastoral care for your assigned class."
        });
      }
    }

    // Update the record to mark it as resolved
    pastoralCareRecord.isActive = false;
    pastoralCareRecord.removedBy = req.user._id;
    pastoralCareRecord.removedDate = new Date();
    pastoralCareRecord.removalReason = "contacted"; // Always set to contacted
    
    // Add reason to notes if provided
    if (reason) {
      pastoralCareRecord.notes += `\n\nإزالة بواسطة ${req.user.name}: ${reason}`;
    }

    await pastoralCareRecord.save();

    console.log(`✅ Pastoral care record resolved for child ${pastoralCareRecord.child.name}`);
    console.log(`   Class: ${pastoralCareRecord.child.class.stage} - ${pastoralCareRecord.child.class.grade}`);
    console.log(`   Action by: ${req.user.name}`);
    console.log(`   Reason: ${reason || "تم الافتقاد"}`);

    res.json({
      success: true,
      message: `تم إزالة ${pastoralCareRecord.child.name} من قائمة الافتقاد بنجاح`,
      data: {
        pastoralCareId: pastoralCareRecord._id,
        childId: pastoralCareRecord.child._id,
        childName: pastoralCareRecord.child.name,
        removedBy: req.user.name,
        reason: reason || "تم الافتقاد",
        timestamp: new Date()
      }
    });

  } catch (error) {
    console.error("❌ Error removing child from pastoral care:", error);
    res.status(500).json({
      success: false,
      error: "Server error while removing child from pastoral care",
      details: error.message
    });
  }
});

// @route   POST /api/pastoral-care/mark-called/:childId
// @desc    Mark a child as called (contacted)
// @access  Protected
router.post("/mark-called/:childId", authMiddleware, async (req, res) => {
  try {
    const { childId } = req.params;
    const { notes } = req.body;

    console.log(`📞 Marking child ${childId} as called`);
    console.log(`📝 Notes: ${notes || "No notes provided"}`);
    console.log(`👤 Called by: ${req.user.name} (${req.user._id})`);

    // Get the child to check permissions
    const child = await Child.findById(childId).populate("class");
    if (!child) {
      return res.status(404).json({
        success: false,
        error: "Child not found"
      });
    }

    // Check permissions
    if (req.user.role !== "admin" && req.user.role !== "serviceLeader") {
      if (!req.user.assignedClass || 
          child.class._id.toString() !== req.user.assignedClass._id.toString()) {
        return res.status(403).json({
          success: false,
          error: "Access denied. You can only manage pastoral care for your assigned class."
        });
      }
    }

    // Get the most recent attendance date for this child
    const mostRecentAttendanceDate = await getMostRecentAttendanceDate([childId]);
    
    if (!mostRecentAttendanceDate) {
      return res.status(404).json({
        success: false,
        error: "No attendance records found for this child"
      });
    }

    console.log(`📅 Most recent attendance date for this child: ${mostRecentAttendanceDate}`);

    // Check if there's an existing pastoral care record for this child
    let pastoralCareRecord = await PastoralCare.findOne({
      child: childId,
      absentDate: mostRecentAttendanceDate,
      isActive: true
    });

    // If no record exists, create one
    if (!pastoralCareRecord) {
      console.log(`📝 No existing record found, creating new one`);
      
      pastoralCareRecord = new PastoralCare({
        child: childId,
        absentDate: mostRecentAttendanceDate,
        addedBy: req.user._id,
        notes: notes || `تم الاتصال بواسطة ${req.user.name}`,
        hasBeenCalled: true,
        calledBy: req.user._id,
        calledAt: new Date(),
        isActive: true
      });
    } else {
      // Update existing record
      console.log(`📝 Updating existing record`);
      
      pastoralCareRecord.hasBeenCalled = true;
      pastoralCareRecord.calledBy = req.user._id;
      pastoralCareRecord.calledAt = new Date();
      
      if (notes) {
        pastoralCareRecord.notes += `\n\nاتصال ${new Date().toLocaleDateString('ar-EG')}: ${notes}`;
      } else {
        pastoralCareRecord.notes += `\n\nتم الاتصال بواسطة ${req.user.name} في ${new Date().toLocaleDateString('ar-EG')}`;
      }
    }

    await pastoralCareRecord.save();

    console.log(`✅ Child ${child.name} marked as called successfully`);
    console.log(`   Class: ${child.class.stage} - ${child.class.grade}`);
    console.log(`   Called by: ${req.user.name}`);
    console.log(`   Time: ${new Date()}`);

    res.json({
      success: true,
      message: `تم تسجيل الاتصال بـ ${child.name} بنجاح`,
      data: {
        pastoralCareId: pastoralCareRecord._id,
        childId: child._id,
        childName: child.name,
        calledBy: req.user.name,
        calledAt: pastoralCareRecord.calledAt,
        notes: notes || null
      }
    });

  } catch (error) {
    console.error("❌ Error marking child as called:", error);
    res.status(500).json({
      success: false,
      error: "Server error while marking child as called",
      details: error.message
    });
  }
});

module.exports = router;
