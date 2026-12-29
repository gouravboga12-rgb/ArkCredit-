const mongoose = require('mongoose');

const cardRequestSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    referenceNumber: { type: String, required: true },
    consumerId: { type: String },
    cardTypeId: { type: String, required: true },
    cardTypeName: { type: String, required: true },
    fullName: { type: String, required: true },
    dateOfBirth: { type: String },
    profileImage: { type: String },
    phone: { type: String, required: true },
    email: { type: String },
    address: { type: String, required: true },
    panNumber: { type: String, required: true },
    aadharNumber: { type: String, required: true },
    panDocName: { type: String },
    panDocData: { type: String },
    monthlyIncome: { type: Number },
    phoneOtpVerified: { type: Boolean, default: false },
    phoneOtpVerifiedAt: { type: String },
    customerConsent: { type: String },
    cibilBureau: { type: String, enum: ['crif', 'transunion'], default: 'crif' },
    cibilScore: { type: Number },
    cibilScoreBand: { type: String },
    cibilMode: { type: String, enum: ['test', 'live'], default: 'test' },
    cibilStatus: { type: String, enum: ['pending', 'verified', 'no_record', 'error'], default: 'pending' },
    cibilErrorMessage: { type: String },
    cibilReferenceNumber: { type: String },
    cibilReport: { type: mongoose.Schema.Types.Mixed },
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'suspended'], default: 'pending' },
    creditLimitApproved: { type: Number },
    ltvLimitPercent: { type: Number, default: 100, min: 1, max: 100 },
    itvLimitPercent: { type: Number, default: 100, min: 1, max: 100 },
    adminRemarks: { type: String },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CardRequest', cardRequestSchema);

