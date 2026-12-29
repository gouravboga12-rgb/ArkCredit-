const mongoose = require('mongoose');

const OtaAssetSchema = new mongoose.Schema(
  {
    hash: { type: String, required: true },
    key: { type: String, required: true },
    contentType: { type: String, default: 'application/octet-stream' },
    url: { type: String, required: true },
    fileExtension: { type: String, default: '' },
  },
  { _id: false }
);

const OtaReleaseSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true }, // UUID or release ID
  runtimeVersion: { type: String, required: true, index: true },
  platform: { type: String, enum: ['android', 'ios'], default: 'android', index: true },
  bundleUrl: { type: String, required: true },
  bundleHash: { type: String, required: true },
  bundleKey: { type: String, required: true },
  assets: { type: [OtaAssetSchema], default: [] },
  releaseNotes: { type: String, default: '' },
  isActive: { type: Boolean, default: true, index: true },
  createdAt: { type: String, default: () => new Date().toISOString() },
});

module.exports = mongoose.model('OtaRelease', OtaReleaseSchema);
