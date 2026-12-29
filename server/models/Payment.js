const mongoose = require('mongoose');

const PaymentSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  transactionRef: { type: String, required: true, unique: true },
  consumerId: { type: String, required: true, index: true },
  planId: { type: String, required: true },
  planTypeId: { type: String, default: 'pt_loan_emi' },
  planTitle: { type: String, default: '' },
  planReference: { type: String, default: '' },
  amount: { type: Number, required: true },
  lateFeePaid: { type: Number, default: 0 },
  installmentDescription: { type: String, default: '' },
  mode: {
    type: String,
    enum: ['UPI', 'CARD', 'NETBANKING', 'DEBIT_CARD', 'CREDIT_CARD', 'WALLET', 'CASH', 'CHEQUE', 'BANK_TRANSFER'],
    default: 'UPI',
  },
  status: { type: String, enum: ['success', 'failed', 'pending'], default: 'success' },
  reference: { type: String, default: '' },
  source: { type: String, default: 'online' },
  recordedBy: { type: String, default: '' },
  receiptUrl: { type: String },
  createdAt: { type: String, default: () => new Date().toISOString() }
});

module.exports = mongoose.model('Payment', PaymentSchema);
