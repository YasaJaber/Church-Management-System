const mongoose = require('mongoose');

// A birthday gift handed to a child for one celebration. Kept apart from GiftDelivery,
// which also resets the consecutive-attendance counter.
const birthdayGiftSchema = new mongoose.Schema({
  child: { type: mongoose.Schema.Types.ObjectId, ref: 'Child', required: true },
  // The date the birthday was celebrated on (YYYY-MM-DD), so each year is tracked separately.
  birthdayDate: { type: String, required: true },
  class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
  deliveredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  deliveredAt: { type: Date, default: Date.now },
});

birthdayGiftSchema.index({ child: 1, birthdayDate: 1 }, { unique: true });

require('../utils/readCache').invalidateOnWrite(birthdayGiftSchema, 'children');

module.exports = mongoose.model('BirthdayGift', birthdayGiftSchema);
