const mongoose = require("mongoose");

const attendanceSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ["child", "servant"],
      required: true,
    },
    person: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      refPath: "personModel",
    },
    personModel: {
      type: String,
      required: true,
      enum: ["Child", "User"],
    },
    date: {
      type: String, // Changed from Date to String
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ["present", "absent", "excused"],
      validate: {
        validator(value) { return value !== 'excused' || this.type === 'servant'; },
        message: 'حالة الاعتذار متاحة للخدام فقط',
      },
      required: true,
    },
    notes: {
      type: String,
      trim: true,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    class: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
    },
  },
  {
    timestamps: true,
  }
);

// Compound index to prevent duplicate attendance records for same person on same date
attendanceSchema.index({ person: 1, date: 1, type: 1 }, { unique: true });

// Index for better query performance
attendanceSchema.index({ date: 1, status: 1 });
attendanceSchema.index({ class: 1, date: 1 });
attendanceSchema.index({ type: 1, date: 1 }); // للفلترة حسب النوع (child/servant)
attendanceSchema.index({ recordedBy: 1, date: 1 }); // لمعرفة من سجل الحضور
attendanceSchema.index({ person: 1, status: 1 }); // لإحصائيات الحضور الفردية
attendanceSchema.index({ class: 1, status: 1, date: 1 }); // لإحصائيات الفصل

require('../utils/readCache').invalidateOnWrite(attendanceSchema, "stats");

module.exports = mongoose.model("Attendance", attendanceSchema);
