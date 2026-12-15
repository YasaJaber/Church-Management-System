const mongoose = require("mongoose");

function omitDerivedFields(doc, data) {
  delete data.nameTrigrams;
  delete data.birthMonthDay;
  return data;
}

const childSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "اسم الطفل مطلوب"],
      trim: true,
      minlength: [2, "اسم الطفل يجب أن يكون على الأقل حرفين"],
      maxlength: [100, "اسم الطفل لا يجب أن يتجاوز 100 حرف"],
    },
    phone: {
      type: String,
      trim: true,
      validate: {
        validator: function (v) {
          // إذا كان الحقل فارغ فهو صحيح
          if (!v) return true;
          // التحقق من أن الرقم لا يحتوي على أحرف غير مرغوب فيها
          // وأن طوله لا يتجاوز 20 حرف
          return /^[\d\+\-\(\)\s]*$/.test(v) && v.length <= 20;
        },
        message: "رقم الهاتف يحتوي على أحرف غير صحيحة أو طوله أكثر من 20 حرف",
      },
    },
    parentName: {
      type: String,
      required: false, // جعلناه اختياري
      trim: true,
    },
    stage: {
      type: String,
      enum: ["Nursery", "Primary", "Preparatory", "Secondary", "Coaching"],
    },
    grade: {
      type: String,
      trim: true,
    },
    class: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
      required: true,
    },
    nameTrigrams: { type: [String], default: undefined, select: false },
    birthMonthDay: { type: String, select: false },
    birthDate: {
      type: String, // Format: YYYY-MM-DD
      default: null,
      validate: {
        validator: function (v) {
          if (!v) return true;
          // التحقق من صيغة التاريخ YYYY-MM-DD
          return /^\d{4}-\d{2}-\d{2}$/.test(v);
        },
        message: "تاريخ الميلاد يجب أن يكون بصيغة YYYY-MM-DD",
      },
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [500, "الملاحظات لا يجب أن تتجاوز 500 حرف"],
    },
    image: {
      type: String, // Cloudinary URL
      default: null,
    },
    imagePublicId: {
      type: String, // Cloudinary public_id for deletion
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true, transform: omitDerivedFields },
    toObject: { virtuals: true, transform: omitDerivedFields },
  }
);

// A literal substring must contain its last three characters. Check the full
// string in the query as well, so the index only narrows the candidates.
function trigrams(value) {
  const chars = Array.from(value.toLowerCase());
  const grams = new Set();
  for (let i = 2; i < chars.length; i++) grams.add(chars.slice(i - 2, i + 1).join(''));
  return [...grams];
}
childSchema.statics.trigrams = trigrams;
childSchema.pre('validate', function () {
  if (this.isModified('name') && this.name) this.nameTrigrams = trigrams(this.name);
  if (this.isModified('birthDate')) this.birthMonthDay = this.birthDate?.slice(5) || null;
});

childSchema.statics.thumbnail = image =>
  image?.replace('/upload/', '/upload/c_fill,w_80,h_80,f_auto,q_auto/') || null;

childSchema.virtual('thumbnail').get(function() {
  return this.constructor.thumbnail(this.image);
});

childSchema.index({ isActive: 1, name: 1, _id: 1 });
childSchema.index({ class: 1, isActive: 1, name: 1, _id: 1 });
childSchema.index({ birthMonthDay: 1, isActive: 1, class: 1 });
childSchema.index({ nameTrigrams: 1, isActive: 1, name: 1, _id: 1 });

// Backfill in bounded batches and never overwrite a concurrent rename.
childSchema.statics.prepareSearch = async function () {
  const cursor = this.collection.find({ nameTrigrams: { $exists: false }, name: { $type: 'string' } },
    { projection: { name: 1 } });
  const batch = [];
  for await (const { _id, name } of cursor) {
    batch.push({ updateOne: {
      filter: { _id, name, nameTrigrams: { $exists: false } },
      update: { $set: { nameTrigrams: trigrams(name) } },
    } });
    if (batch.length >= 500) await this.collection.bulkWrite(batch.splice(0));
  }
  if (batch.length) await this.collection.bulkWrite(batch);
};

// Only update the derived field, including when upgrading from a previous server.
childSchema.statics.prepareBirthdays = function () {
  const monthDay = { $substrCP: ['$birthDate', 5, 5] };
  return this.collection.updateMany(
    { birthDate: { $type: 'string' }, $expr: { $ne: ['$birthMonthDay', monthDay] } },
    [{ $set: { birthMonthDay: monthDay } }]
  );
};

// Virtual for optimized full image URL
childSchema.virtual('optimizedImage').get(function() {
  if (!this.image) return null;
  return this.image.replace('/upload/', '/upload/f_auto,q_auto/');
});

// Indexes for better query performance
childSchema.index({ class: 1, isActive: 1 }); // للبحث عن أطفال فصل معين
childSchema.index({ isActive: 1, name: 1 }); // للبحث والترتيب بالاسم
childSchema.index({ class: 1, name: 1 }); // للبحث في فصل مع الترتيب
childSchema.index({ stage: 1, grade: 1 }); // للفلترة حسب المرحلة والصف
childSchema.index({ birthDate: 1, isActive: 1 }); // للبحث عن أعياد الميلاد

require('../utils/readCache').invalidateOnWrite(childSchema, "children", "stats");

module.exports = mongoose.model("Child", childSchema);
