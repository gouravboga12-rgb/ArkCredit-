const mongoose = require('mongoose');

const CibilCacheSchema = new mongoose.Schema({
  referenceNumber: { type: String, required: true, unique: true, index: true },
  consumerId: { type: String, default: null },
  phone: { type: String, required: true, index: true },
  pan: { type: String, required: true },
  report: { type: mongoose.Schema.Types.Mixed, required: true },
  expiresAt: {
    type: Date,
    default: () => new Date(Date.now() + 2 * 60 * 60 * 1000), // 2 hours TTL
    index: { expires: 0 },
  },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('CibilCache', CibilCacheSchema);
