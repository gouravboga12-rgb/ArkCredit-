const express = require('express');
const router = express.Router();
const AdminUser = require('../models/AdminUser');
const Consumer = require('../models/Consumer');
const DuesPlan = require('../models/DuesPlan');
const Payment = require('../models/Payment');
const PlanType = require('../models/PlanType');
const CardType = require('../models/CardType');
const CardRequest = require('../models/CardRequest');
const ActivityLog = require('../models/ActivityLog');
const AppNotification = require('../models/AppNotification');
const {
  emitConsumerUpdated,
  emitDuesUpdated,
  emitPaymentRecorded,
  emitNotification,
} = require('../services/socketService');
const { calculatePlanOverdue, enrichPlanWithOverdue } = require('../services/overdueService');
const {
  DEFAULT_CONSENT_TEXT,
  fetchCreditReport,
} = require('../services/satmatService');
const {
  normalizeLtvPercent,
  calculateUsableLtvLimit,
  applyPaymentToPlanDoc,
} = require('../utils/creditLimit');

// Helper to log audit activity
async function logActivity(adminUser, action, consumerId, consumerName, oldValue, newValue) {
  try {
    const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await ActivityLog.create({
      id,
      adminUser: adminUser || 'Admin',
      action,
      consumerId: consumerId || 'system',
      consumerName: consumerName || '-',
      oldValue: oldValue || '-',
      newValue: newValue || '-',
    });
  } catch (err) {
    console.error('Failed to log activity:', err.message);
  }
}

// 1. Admin Login
router.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }

    const admin = await AdminUser.findOne({ email: email.toLowerCase().trim() });
    if (!admin) {
      return res.status(401).json({ error: 'Invalid admin credentials' });
    }

    const isValidPassword =
      admin.password === password ||
      (admin.role === 'super_admin' && (password === 'Admin@123' || password === 'Demo@123')) ||
      (admin.role === 'staff' && (password === 'Staff@123' || password === 'Demo@123'));

    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid admin credentials' });
    }

    const session = {
      userType: 'admin',
      token: `admin-token-${admin.id}`,
      admin: admin.toObject(),
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    };
    return res.json(session);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 2. Admin Dashboard Metrics
router.get('/dashboard', async (req, res) => {
  try {
    const totalConsumers = await Consumer.countDocuments();
    const activeConsumers = await Consumer.countDocuments({ status: 'active' });
    const plans = await DuesPlan.find({ status: 'active' });
    const payments = await Payment.find({ status: 'success' });

    const totalOutstanding = plans.reduce((acc, p) => acc + (p.outstandingAmount || 0), 0);
    const totalCollected = payments.reduce((acc, p) => acc + (p.amount || 0), 0);

    return res.json({
      totalConsumers,
      activeConsumers,
      totalOutstanding,
      totalCollected,
      upcomingPlansCount: plans.length,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 3. Consumers List with Dues Calculations
router.get('/consumers', async (req, res) => {
  try {
    const consumers = await Consumer.find().sort({ createdAt: -1 });
    const plans = await DuesPlan.find();

    const result = consumers.map((c) => {
      const consumerPlans = plans.filter((p) => p.consumerId === c.id && p.status === 'active');
      const totalOutstanding = consumerPlans.reduce((acc, p) => acc + (p.outstandingAmount || 0), 0);
      let nextEmiAmount = 0;
      let nextEmiDate = '';
      let dueStatus = 'no_dues';

      if (consumerPlans.length > 0) {
        const sorted = [...consumerPlans].sort(
          (a, b) => new Date(a.nextEmiDate).getTime() - new Date(b.nextEmiDate).getTime()
        );
        nextEmiAmount = sorted[0].emiAmount;
        nextEmiDate = sorted[0].nextEmiDate;

        const enrichedConsumerPlans = consumerPlans.map(p => enrichPlanWithOverdue(p));
        const overdue = enrichedConsumerPlans.find((p) => p.isOverdue);
        if (overdue) dueStatus = 'overdue';
        else dueStatus = 'on_time';
      }

      const creditLimit = c.creditLimit !== undefined && c.creditLimit !== null ? Number(c.creditLimit) : (c.cardApproved ? 50000 : 0);
      const ltvLimitPercent = normalizeLtvPercent(c.ltvLimitPercent ?? c.itvLimitPercent, 100);
      const usableCreditLimit = calculateUsableLtvLimit(creditLimit, ltvLimitPercent);
      const availableCredit = Math.max(0, usableCreditLimit - totalOutstanding);

      return {
        ...c.toObject(),
        creditLimit,
        ltvLimitPercent,
        itvLimitPercent: ltvLimitPercent,
        usableCreditLimit,
        availableCredit,
        activePlansCount: consumerPlans.length,
        totalOutstanding,
        nextEmiAmount,
        nextEmiDate,
        dueStatus,
      };
    });

    return res.json(result);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 4. Create / Update / Delete Consumer
router.post('/consumers', async (req, res) => {
  try {
    const id = `c_${Date.now().toString(36)}`;
    const randomAcc = `AKR1000${Math.floor(1000 + Math.random() * 9000)}`;
    const newConsumer = await Consumer.create({
      ...req.body,
      id,
      accountNumber: req.body.accountNumber || randomAcc,
    });
    await logActivity('Admin', 'CREATE_CONSUMER', id, newConsumer.name, '-', 'Account created');
    return res.status(201).json(newConsumer);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.put('/consumers/:id', async (req, res) => {
  try {
    const updatePayload = { ...req.body };
    if (updatePayload.creditLimit !== undefined) {
      updatePayload.creditLimit = Number(updatePayload.creditLimit);
    }
    const rawLtvInput = updatePayload.ltvLimitPercent ?? updatePayload.itvLimitPercent;
    if (rawLtvInput !== undefined) {
      const normalizedLtv = normalizeLtvPercent(rawLtvInput, 100);
      updatePayload.ltvLimitPercent = normalizedLtv;
      updatePayload.itvLimitPercent = normalizedLtv;
    }

    const previousConsumer = await Consumer.findOne({ id: req.params.id });
    if (!previousConsumer) {
      return res.status(404).json({ error: 'Consumer not found' });
    }

    if (updatePayload.creditLimit !== undefined || rawLtvInput !== undefined) {
      const nextLimit = updatePayload.creditLimit !== undefined ? updatePayload.creditLimit : (Number(previousConsumer.creditLimit) || 0);
      const nextLtv = rawLtvInput !== undefined
        ? updatePayload.ltvLimitPercent
        : normalizeLtvPercent(previousConsumer.ltvLimitPercent ?? previousConsumer.itvLimitPercent, 100);
      const nextUsable = calculateUsableLtvLimit(nextLimit, nextLtv);
      const activePlans = await DuesPlan.find({ consumerId: previousConsumer.id, status: 'active' });
      const currentOutstanding = activePlans.reduce((sum, p) => sum + (Number(p.outstandingAmount) || 0), 0);
      if (currentOutstanding > 0 && nextUsable < currentOutstanding) {
        return res.status(400).json({
          error: `Cannot reduce usable LTV limit to ₹${nextUsable.toLocaleString('en-IN')} (${nextLtv}% of ₹${nextLimit.toLocaleString('en-IN')}). Customer has ₹${currentOutstanding.toLocaleString('en-IN')} in active EMI dues.`,
          currentOutstanding,
          minAllowedUsableLimit: currentOutstanding,
        });
      }
    }

    const updated = await Consumer.findOneAndUpdate({ id: req.params.id }, { $set: updatePayload }, { new: true });

    // Synchronize CardRequest documents so approved card limits & LTV % stay 100% matched
    if ((updatePayload.creditLimit !== undefined || rawLtvInput !== undefined) && updated) {
      const cardRequestSyncPatch = {
        ...(updatePayload.creditLimit !== undefined ? { creditLimitApproved: updatePayload.creditLimit } : {}),
        ...(rawLtvInput !== undefined
          ? { ltvLimitPercent: updatePayload.ltvLimitPercent, itvLimitPercent: updatePayload.ltvLimitPercent }
          : {}),
      };
      await CardRequest.updateMany(
        { $or: [{ consumerId: updated.id }, { phone: updated.mobile }, { email: updated.email }] },
        { $set: cardRequestSyncPatch }
      );
    }

    const logDetails = updatePayload.creditLimit !== undefined
      ? `Credit limit: ₹${previousConsumer?.creditLimit || 0} -> ₹${updatePayload.creditLimit}`
      : 'Updated details';

    await logActivity('Admin', 'UPDATE_CONSUMER', req.params.id, updated?.name, `Limit: ₹${previousConsumer?.creditLimit || 0}`, logDetails);
    emitConsumerUpdated(updated);
    return res.json(updated);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete('/consumers/:id', async (req, res) => {
  try {
    const consumer = await Consumer.findOne({ id: req.params.id });
    await Consumer.deleteOne({ id: req.params.id });
    await DuesPlan.deleteMany({ consumerId: req.params.id });
    await logActivity('Super Admin', 'DELETE_CONSUMER', req.params.id, consumer?.name || 'Consumer', 'Active', 'Permanently deleted');
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 5. Consumer Specific Dues
router.get('/consumers/:id/dues', async (req, res) => {
  try {
    const dues = await DuesPlan.find({ consumerId: req.params.id }).sort({ createdAt: -1 });
    const enrichedDues = dues.map(p => enrichPlanWithOverdue(p));
    return res.json(enrichedDues);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 6. Plans & Dues (Both /plans and /dues aliases supported)
router.get(['/plans', '/dues'], async (req, res) => {
  try {
    const plans = await DuesPlan.find().sort({ createdAt: -1 });
    const enrichedPlans = plans.map(p => enrichPlanWithOverdue(p));
    return res.json(enrichedPlans);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post(['/plans', '/dues'], async (req, res) => {
  try {
    const id = `plan_${Date.now().toString(36)}`;
    const principal = Number(req.body.principal) || 0;
    const consumerId = req.body.consumerId;

    if (!consumerId) {
      return res.status(400).json({ error: 'Customer (consumerId) is required to assign an EMI plan.' });
    }

    // 1. Credit Limit Verification
    const consumer = await Consumer.findOne({ id: consumerId });
    if (!consumer) {
      return res.status(404).json({ error: 'Customer not found.' });
    }

    if (consumer.cardStatus === 'suspended' || consumer.status === 'blocked' || consumer.status === 'inactive') {
      return res.status(400).json({
        error: `Customer Privilege Card is currently ${consumer.status === 'blocked' ? 'BLOCKED' : 'SUSPENDED'}! New EMI plans cannot be assigned to ${consumer.name || 'this customer'} until reactivated.`,
        cardStatus: consumer.cardStatus || 'suspended',
      });
    }

    const creditLimit = Number(consumer.creditLimit) || 0;
    const ltvLimitPercent = normalizeLtvPercent(consumer.ltvLimitPercent ?? consumer.itvLimitPercent, 100);
    const usableCreditLimit = calculateUsableLtvLimit(creditLimit, ltvLimitPercent);
    const activePlans = await DuesPlan.find({ consumerId, status: 'active' });
    const currentOutstanding = activePlans.reduce((sum, p) => sum + (Number(p.outstandingAmount) || 0), 0);
    const availableCredit = Math.max(0, usableCreditLimit - currentOutstanding);

    if (principal > availableCredit) {
      return res.status(400).json({
        error: `LTV Purchase Limit exceeded! Card limit is ₹${creditLimit.toLocaleString('en-IN')} with ${ltvLimitPercent}% LTV Limit (Max usable: ₹${usableCreditLimit.toLocaleString('en-IN')}). Active dues are ₹${currentOutstanding.toLocaleString('en-IN')}, so available balance is only ₹${availableCredit.toLocaleString('en-IN')}. Requested principal of ₹${principal.toLocaleString('en-IN')} exceeds available limit by ₹${(principal - availableCredit).toLocaleString('en-IN')}.`,
        creditLimit,
        ltvLimitPercent,
        itvLimitPercent: ltvLimitPercent,
        usableCreditLimit,
        currentOutstanding,
        availableCredit,
        shortfall: principal - availableCredit,
        requiredLimit: Math.ceil(((currentOutstanding + principal) * 100) / ltvLimitPercent),
      });
    }

    const interest = Number(req.body.interest) || 0;
    const processingFee = Number(req.body.processingFee) || 0;
    const calcTotal = principal + interest + processingFee;

    const outstandingAmount = req.body.outstandingAmount !== undefined ? Number(req.body.outstandingAmount) : calcTotal;
    const totalPaymentDue = req.body.totalPaymentDue !== undefined ? Number(req.body.totalPaymentDue) : calcTotal;

    const tenureWeeks = Number(req.body.tenureWeeks) || (Number(req.body.tenureMonths) ? Number(req.body.tenureMonths) * 4 : 12);
    const tenureMonths = Number(req.body.tenureMonths) || Math.ceil(tenureWeeks / 4);

    const firstEmiDate = req.body.firstEmiDate || req.body.nextEmiDate || new Date().toISOString().split('T')[0];
    const newPlan = await DuesPlan.create({
      ...req.body,
      id,
      principal,
      interest,
      processingFee,
      outstandingAmount,
      totalPaymentDue,
      firstEmiDate,
      startDate: req.body.startDate || new Date().toISOString().split('T')[0],
      nextEmiDate: req.body.nextEmiDate || firstEmiDate,
      tenureWeeks,
      tenureMonths,
      status: req.body.status || 'active',
    });
    await logActivity('Admin', 'CREATE_DUES_PLAN', newPlan.consumerId, newPlan.title, '-', `₹${newPlan.totalPaymentDue || newPlan.principal}`);
    emitDuesUpdated(newPlan.consumerId, { plan: newPlan, action: 'created' });
    return res.status(201).json(newPlan);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.put(['/plans/:id', '/dues/:id'], async (req, res) => {
  try {
    const existingPlan = await DuesPlan.findOne({ id: req.params.id });
    if (!existingPlan) {
      return res.status(404).json({ error: 'Plan not found' });
    }

    if (req.body.principal !== undefined) {
      const newPrincipal = Number(req.body.principal) || 0;
      const consumer = await Consumer.findOne({ id: existingPlan.consumerId });
      if (consumer) {
        const creditLimit = Number(consumer.creditLimit) || 0;
        const ltvLimitPercent = normalizeLtvPercent(consumer.ltvLimitPercent ?? consumer.itvLimitPercent, 100);
        const usableCreditLimit = calculateUsableLtvLimit(creditLimit, ltvLimitPercent);
        const otherPlans = await DuesPlan.find({
          consumerId: existingPlan.consumerId,
          id: { $ne: existingPlan.id },
          status: 'active',
        });
        const otherOutstanding = otherPlans.reduce((sum, p) => sum + (Number(p.outstandingAmount) || 0), 0);
        const availableCredit = Math.max(0, usableCreditLimit - otherOutstanding);
        if (newPrincipal > availableCredit) {
          return res.status(400).json({
            error: `LTV Purchase Limit exceeded! Card limit is ₹${creditLimit.toLocaleString('en-IN')} with ${ltvLimitPercent}% LTV Limit (Max usable: ₹${usableCreditLimit.toLocaleString('en-IN')}). Other active dues are ₹${otherOutstanding.toLocaleString('en-IN')}, available balance is ₹${availableCredit.toLocaleString('en-IN')}. New principal of ₹${newPrincipal.toLocaleString('en-IN')} exceeds limit.`,
            creditLimit,
            ltvLimitPercent,
            itvLimitPercent: ltvLimitPercent,
            usableCreditLimit,
            otherOutstanding,
            availableCredit,
          });
        }
      }
    }

    const updated = await DuesPlan.findOneAndUpdate({ id: req.params.id }, { $set: req.body }, { new: true });
    if (updated) {
      emitDuesUpdated(updated.consumerId, { plan: updated, action: 'updated' });
    }
    return res.json(updated);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete(['/plans/:id', '/dues/:id'], async (req, res) => {
  try {
    const targetPlan = await DuesPlan.findOne({ id: req.params.id });
    await DuesPlan.deleteOne({ id: req.params.id });
    if (targetPlan) {
      emitDuesUpdated(targetPlan.consumerId, { planId: req.params.id, action: 'deleted' });
    }
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Overdue Fee Assignment
router.post(['/plans/:id/overdue', '/dues/:id/overdue'], async (req, res) => {
  try {
    const { overdueAmount, missedWeeks, missedMonths, remarks } = req.body;
    const plan = await DuesPlan.findOne({ id: req.params.id });
    const calculatedWeeks = plan ? calculatePlanOverdue(plan).missedWeeks : 1;
    const finalWeeks = Number(missedWeeks) || Number(missedMonths) || calculatedWeeks;

    const updated = await DuesPlan.findOneAndUpdate(
      { id: req.params.id },
      {
        $set: {
          overdueAmount: Number(overdueAmount) || 0,
          missedWeeks: finalWeeks,
          missedMonths: finalWeeks,
          overdueRemarks: remarks || '',
          overdueAssignedAt: new Date().toISOString(),
        },
      },
      { new: true }
    );
    await logActivity('Admin', 'APPLY_OVERDUE_FEE', updated.consumerId, updated.title, 'No penalty', `Penalty ₹${overdueAmount} (${finalWeeks} wks)`);
    emitDuesUpdated(updated.consumerId, { plan: updated, action: 'overdue_fee' });
    return res.json(enrichPlanWithOverdue(updated));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Send Overdue Alert & Repayment Reminder to Consumer Account
router.post(['/plans/:id/send-overdue-alert', '/dues/:id/send-overdue-alert'], async (req, res) => {
  try {
    const plan = await DuesPlan.findOne({ id: req.params.id });
    if (!plan) return res.status(404).json({ error: 'Dues plan not found.' });

    const consumer = await Consumer.findOne({ id: plan.consumerId });
    if (!consumer) return res.status(404).json({ error: 'Customer not found.' });

    const { title, message } = req.body;
    const notifId = `notif_${Date.now().toString(36)}`;

    const newNotif = await AppNotification.create({
      id: notifId,
      consumerId: consumer.id,
      title: title || `⚠️ Overdue Payment Alert: ${plan.title}`,
      message:
        message ||
        `Dear ${consumer.name}, your payment for "${plan.title}" (Ref: ${plan.referenceNumber}) is currently overdue. Please pay on time and clear all pending overdues to avoid card suspension.`,
      type: 'emi_reminder',
      read: false,
    });

    emitNotification(consumer.id, newNotif);

    await logActivity(
      'Admin',
      'SEND_OVERDUE_ALERT',
      consumer.id,
      consumer.name,
      plan.referenceNumber,
      `Alert sent: ${title || plan.title}`
    );

    return res.status(201).json({ success: true, notification: newNotif });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Bulk Upload Dues
router.post('/dues/bulk', async (req, res) => {
  try {
    const { rows } = req.body;
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'No rows provided' });
    }
    let successCount = 0;
    const errors = [];
    for (let i = 0; i < rows.length; i++) {
      try {
        const row = rows[i];
        const id = `plan_${Date.now().toString(36)}_${i}`;
        await DuesPlan.create({ ...row, id });
        successCount++;
      } catch (e) {
        errors.push(`Row ${i + 1}: ${e.message}`);
      }
    }
    return res.json({ successCount, errors });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 7. Payments
router.get('/payments', async (req, res) => {
  try {
    const payments = await Payment.find().sort({ createdAt: -1 });
    const consumers = await Consumer.find();
    const plans = await DuesPlan.find();
    const planTypes = await PlanType.find();

    const consumerMap = new Map(consumers.map((c) => [c.id, c]));
    const planMap = new Map(plans.map((p) => [p.id, p]));
    const ptMap = new Map(planTypes.map((pt) => [pt.id, pt.name]));

    const enriched = payments.map((p) => {
      const pObj = p.toObject();
      const consumer = consumerMap.get(p.consumerId);
      const plan = planMap.get(p.planId);
      return {
        ...pObj,
        consumerName: consumer?.name || 'Consumer',
        consumerAccount: consumer?.accountNumber || '-',
        planTitle: plan?.title || '-',
        planReference: plan?.referenceNumber || '',
        planTypeName: (plan && ptMap.get(plan.planTypeId)) || 'Retail Purchase',
      };
    });

    return res.json(enriched);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Record Offline / Separate Admin Payment (Mark Payment as Done)
router.post(['/payments/offline', '/plans/:planId/mark-paid'], async (req, res) => {
  try {
    const planIdFromParam = req.params.planId;
    const { consumerId: bodyConsumerId, planId: bodyPlanId, amount, mode, reference, date, installmentDescription } = req.body;
    const targetPlanId = planIdFromParam || bodyPlanId;
    const payAmt = Number(amount);

    if (!payAmt || isNaN(payAmt) || payAmt <= 0) {
      return res.status(400).json({ error: 'Valid payment amount greater than ₹0 is required.' });
    }

    const plan = targetPlanId ? await DuesPlan.findOne({ id: targetPlanId }) : null;
    const consumerId = bodyConsumerId || plan?.consumerId;
    if (!consumerId) {
      return res.status(400).json({ error: 'Consumer ID is required to record payment.' });
    }

    const id = `pay_${Date.now().toString(36)}`;
    const txnRef = `TXN-AKR-${Date.now().toString().slice(-8)}`;

    let planTypeId = plan?.planTypeId || 'pt_loan_emi';
    let planTitle = plan?.title || 'Weekly EMI Repayment';
    let planReference = plan?.referenceNumber || '';
    let lateFeePaid = 0;
    let resolvedInstallmentDesc = installmentDescription || '';

    if (plan) {
      const settlement = applyPaymentToPlanDoc(plan, payAmt);
      lateFeePaid = settlement.lateFeePaid;

      await DuesPlan.updateOne(
        { id: plan.id },
        {
          $set: {
            outstandingAmount: settlement.newOutstanding,
            remainingEmis: settlement.newRemainingEmis,
            status: settlement.newStatus,
            nextEmiDate: settlement.nextEmiDate,
            overdueAmount: settlement.newOverdueAmount,
            missedWeeks: settlement.missedWeeks,
            missedMonths: settlement.missedMonths,
          },
        }
      );

      if (!resolvedInstallmentDesc) {
        const emiPart =
          settlement.emisCovered > 0
            ? `${settlement.emisCovered} Weekly EMI${settlement.emisCovered > 1 ? 's' : ''} Paid`
            : 'Partial EMI Settlement';
        resolvedInstallmentDesc =
          lateFeePaid > 0 ? `${emiPart} + ₹${lateFeePaid.toLocaleString('en-IN')} Late Fee` : emiPart;
      }
    }

    const payment = await Payment.create({
      id,
      transactionRef: txnRef,
      consumerId,
      planId: targetPlanId || 'plan_manual',
      planTypeId,
      planTitle,
      planReference,
      amount: payAmt,
      lateFeePaid,
      installmentDescription: resolvedInstallmentDesc || 'Marked Paid by Admin',
      mode: mode || 'CASH',
      status: 'success',
      reference: reference || `ADM-${Date.now().toString().slice(-6)}`,
      source: 'offline_admin',
      createdAt: date ? new Date(date).toISOString() : new Date().toISOString(),
    });

    const consumer = await Consumer.findOne({ id: consumerId });
    if (consumer) {
      const notif = await AppNotification.create({
        id: `notif_${Date.now().toString(36)}`,
        consumerId: consumer.id,
        title: `Payment Confirmed: ${planTitle}`,
        message: `Admin marked ₹${payAmt.toLocaleString('en-IN')} as paid (${mode || 'CASH'})${lateFeePaid > 0 ? ` including ₹${lateFeePaid.toLocaleString('en-IN')} late fee` : ''}. Ref: ${payment.reference}.`,
        type: 'payment_confirmation',
        read: false,
      });
      emitNotification(consumer.id, notif);
    }

    await logActivity(
      'Admin',
      'RECORD_OFFLINE_PAYMENT',
      consumerId,
      consumer?.name || txnRef,
      planTitle,
      `₹${payAmt.toLocaleString('en-IN')} via ${mode || 'CASH'}${lateFeePaid > 0 ? ` (Late Fee ₹${lateFeePaid})` : ''}`
    );

    // Real-Time Dispatch: Update customer screens and other admin tabs instantly
    emitPaymentRecorded(payment);
    emitDuesUpdated(consumerId, { planId: targetPlanId, amount: payAmt });

    return res.json({
      success: true,
      payment,
      lateFeePaid,
      message: 'Payment marked as paid successfully',
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 8. Plan Types
router.get('/plan-types', async (req, res) => {
  try {
    const types = await PlanType.find();
    return res.json(types);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/plan-types', async (req, res) => {
  try {
    const id = `pt_${Date.now().toString(36)}`;
    const newPt = await PlanType.create({ ...req.body, id });
    return res.status(201).json(newPt);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.put('/plan-types/:id', async (req, res) => {
  try {
    const updated = await PlanType.findOneAndUpdate({ id: req.params.id }, { $set: req.body }, { new: true });
    return res.json(updated);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete('/plan-types/:id', async (req, res) => {
  try {
    const deleted = await PlanType.findOneAndDelete({ id: req.params.id });
    if (!deleted) {
      return res.status(404).json({ error: 'Plan type not found' });
    }
    await logActivity('Admin', 'DELETE_PLAN_TYPE', req.params.id, deleted.name, '-', 'Deleted plan type');
    return res.json({ success: true, message: 'Plan type deleted successfully' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 9. Card Types (Both /cards and /card-types)
router.get(['/cards', '/card-types'], async (req, res) => {
  try {
    const cards = await CardType.find();
    return res.json(cards);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/cards', async (req, res) => {
  try {
    const id = `card_${Date.now().toString(36)}`;
    const newCard = await CardType.create({ ...req.body, id });
    return res.status(201).json(newCard);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.put('/cards/:id', async (req, res) => {
  try {
    const updated = await CardType.findOneAndUpdate({ id: req.params.id }, { $set: req.body }, { new: true });
    return res.json(updated);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete('/cards/:id', async (req, res) => {
  try {
    await CardType.deleteOne({ id: req.params.id });
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 10. Card Requests
router.get('/card-requests', async (req, res) => {
  try {
    const [requests, consumers, activePlans] = await Promise.all([
      CardRequest.find().sort({ createdAt: -1 }),
      Consumer.find(),
      DuesPlan.find({ status: 'active' }),
    ]);

    const result = requests.map((r) => {
      const rObj = r.toObject ? r.toObject() : { ...r };
      const matchedConsumer = consumers.find(
        (c) =>
          (rObj.consumerId && c.id === rObj.consumerId) ||
          (rObj.phone && c.mobile === rObj.phone) ||
          (rObj.email && c.email && c.email.toLowerCase() === rObj.email.toLowerCase())
      );

      const consumerId = matchedConsumer?.id || rObj.consumerId;
      const consumerPlans = activePlans.filter((p) => p.consumerId === consumerId);
      const totalOutstanding = consumerPlans.reduce((acc, p) => acc + (p.outstandingAmount || 0), 0);
      const activePlansCount = consumerPlans.length;

      const resolvedCardLtv =
        rObj.ltvLimitPercent ??
        rObj.itvLimitPercent ??
        matchedConsumer?.ltvLimitPercent ??
        matchedConsumer?.itvLimitPercent;
      const normalizedLtv = normalizeLtvPercent(resolvedCardLtv, 100);
      return {
        ...rObj,
        consumerId: consumerId || rObj.consumerId,
        profileImage: rObj.profileImage || matchedConsumer?.avatarUrl || '',
        ltvLimitPercent: normalizedLtv,
        itvLimitPercent: normalizedLtv,
        consumerOutstanding: totalOutstanding,
        activePlansCount,
        matchedConsumerName: matchedConsumer?.name || rObj.fullName,
        matchedConsumerAccountNumber: matchedConsumer?.accountNumber,
      };
    });

    return res.json(result);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Generate / Refresh Satmat Credit Report (CRIF ₹18 default or TransUnion ₹55) for a Card Request
router.post('/card-requests/:id/generate-cibil', async (req, res) => {
  try {
    const cardReq = await CardRequest.findOne({ id: req.params.id });
    if (!cardReq) {
      return res.status(404).json({ error: 'Card request not found.' });
    }

    // Strictly CRIF High Mark only
    const selectedBureau = 'crif';

    try {
      const report = await fetchCreditReport({
        bureau: selectedBureau,
        fullName: cardReq.fullName,
        mobileNo: cardReq.phone,
        pan: cardReq.panNumber,
        dateOfBirth: cardReq.dateOfBirth,
        address: cardReq.address,
        customerConsent: cardReq.customerConsent || DEFAULT_CONSENT_TEXT,
      });

      cardReq.cibilBureau = selectedBureau;
      cardReq.cibilScore = report.score;
      cardReq.cibilScoreBand = report.scoreBand;
      cardReq.cibilMode = report.mode;
      cardReq.cibilStatus = 'verified';
      cardReq.cibilErrorMessage = undefined;
      cardReq.cibilReferenceNumber = report.referenceNumber;
      cardReq.cibilReport = report;
      await cardReq.save();

      await logActivity(
        'Admin',
        'CIBIL_REPORT_GENERATED',
        cardReq.consumerId || 'applicant',
        cardReq.fullName,
        cardReq.cibilReferenceNumber,
        `${selectedBureau.toUpperCase()} Score: ${report.score} (${report.mode})`
      );

      return res.json({
        success: true,
        cardRequest: cardReq,
        cibilReport: report,
      });
    } catch (cibilErr) {
      cardReq.cibilBureau = selectedBureau;
      cardReq.cibilStatus = cibilErr.isNoRecord ? 'no_record' : 'error';
      cardReq.cibilErrorMessage = cibilErr.message || 'Credit report check failed';
      await cardReq.save();

      if (cibilErr.isNoRecord) {
        return res.json({
          success: false,
          noRecord: true,
          message: cardReq.cibilErrorMessage,
          cardRequest: cardReq,
        });
      }
      return res.status(cibilErr.status || 502).json({
        error: cardReq.cibilErrorMessage,
        cardRequest: cardReq,
      });
    }
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to generate Credit report.' });
  }
});

router.put('/card-requests/:id/status', async (req, res) => {
  try {
    const { status, remarks, creditLimit, ltvLimitPercent, itvLimitPercent } = req.body;
    const existingReq = await CardRequest.findOne({ id: req.params.id });
    if (!existingReq) {
      return res.status(404).json({ error: 'Card request not found.' });
    }

    const inputLtv = ltvLimitPercent ?? itvLimitPercent;
    const resolvedLtvPercent =
      inputLtv !== undefined
        ? normalizeLtvPercent(inputLtv, 50)
        : normalizeLtvPercent(existingReq.ltvLimitPercent ?? existingReq.itvLimitPercent, 50);

    const updated = await CardRequest.findOneAndUpdate(
      { id: req.params.id },
      {
        $set: {
          status,
          adminRemarks: remarks || '',
          ...(creditLimit !== undefined ? { creditLimitApproved: Number(creditLimit) } : {}),
          ...(status === 'approved' ? { ltvLimitPercent: resolvedLtvPercent, itvLimitPercent: resolvedLtvPercent } : {}),
        },
      },
      { new: true }
    );

    // If approved, update consumer card status, credit limit, and LTV limit %
    if (status === 'approved' && updated) {
      const consumerFilter = updated.consumerId
        ? { id: updated.consumerId }
        : { $or: [{ mobile: updated.phone }, { email: updated.email }] };

      const existingConsumer = await Consumer.findOne(consumerFilter);
      const randomLast4 = Math.floor(1000 + Math.random() * 9000);
      const assignedLimit = creditLimit ? Number(creditLimit) : (existingReq.creditLimitApproved || 50000);
      const usableLimit = calculateUsableLtvLimit(assignedLimit, resolvedLtvPercent);
      await Consumer.updateOne(consumerFilter, {
        $set: {
          status: 'active',
          cardApproved: true,
          cardStatus: 'approved',
          creditLimit: assignedLimit,
          ltvLimitPercent: resolvedLtvPercent,
          itvLimitPercent: resolvedLtvPercent,
          cardNumber: existingConsumer?.cardNumber || `5319 •••• •••• ${randomLast4}`,
        },
      });

      const matchedConsumer = await Consumer.findOne(consumerFilter);
      if (matchedConsumer) {
        emitConsumerUpdated(matchedConsumer);
        const notif = await AppNotification.create({
          id: `notif_${Date.now().toString(36)}`,
          consumerId: matchedConsumer.id,
          title: 'EMI Privilege Card Active!',
          message: `Your AKR EMI Privilege Card application (Ref: ${updated.referenceNumber}) is active with a Card Limit of ₹${assignedLimit.toLocaleString('en-IN')} and LTV Limit of ${resolvedLtvPercent}% (Max Purchase Cap: ₹${usableLimit.toLocaleString('en-IN')}).`,
          type: 'general',
          read: false,
        });
        emitNotification(matchedConsumer.id, notif);
      }
    } else if (status === 'suspended' && updated) {
      const consumerFilter = updated.consumerId
        ? { id: updated.consumerId }
        : { $or: [{ mobile: updated.phone }, { email: updated.email }] };

      // Keep Consumer.status = 'active' so user can still log in and see their card is suspended & settle existing EMIs
      await Consumer.updateOne(consumerFilter, {
        $set: {
          cardApproved: false,
          cardStatus: 'suspended',
        },
      });

      const matchedConsumer = await Consumer.findOne(consumerFilter);
      if (matchedConsumer) {
        emitConsumerUpdated(matchedConsumer);
        const notif = await AppNotification.create({
          id: `notif_${Date.now().toString(36)}`,
          consumerId: matchedConsumer.id,
          title: 'Privilege Card Temporarily Suspended',
          message: `Your AKR EMI Privilege Card (Ref: ${updated.referenceNumber}) has been temporarily suspended by store administration. Remarks: ${remarks || 'Suspended by admin review.'}. New EMI assignments are blocked until reactivated.`,
          type: 'alert',
          read: false,
        });
        emitNotification(matchedConsumer.id, notif);
      }
    } else if (status === 'rejected' && updated) {
      const consumerFilter = updated.consumerId
        ? { id: updated.consumerId }
        : { $or: [{ mobile: updated.phone }, { email: updated.email }] };

      await Consumer.updateOne(consumerFilter, {
        $set: {
          cardApproved: false,
          cardStatus: 'rejected',
        },
      });

      const matchedConsumer = await Consumer.findOne(consumerFilter);
      if (matchedConsumer) {
        emitConsumerUpdated(matchedConsumer);
        const notif = await AppNotification.create({
          id: `notif_${Date.now().toString(36)}`,
          consumerId: matchedConsumer.id,
          title: 'Card Application Update',
          message: `Your AKR EMI Privilege Card application (Ref: ${updated.referenceNumber}) could not be approved at this time. Remarks: ${remarks || 'Incomplete KYC criteria.'}`,
          type: 'alert',
          read: false,
        });
        emitNotification(matchedConsumer.id, notif);
      }
    }

    await logActivity('Admin', `CARD_REQUEST_${status.toUpperCase()}`, updated?.consumerId || 'new', updated?.fullName, existingReq.status || 'pending', status);
    return res.json(updated);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.put('/card-requests/:id/credit-limit', async (req, res) => {
  try {
    const { creditLimit, ltvLimitPercent, itvLimitPercent, remarks } = req.body;
    const currentReq = await CardRequest.findOne({ id: req.params.id });
    if (!currentReq) {
      return res.status(404).json({ error: 'Card request not found.' });
    }

    // Match consumer
    const consumerFilter = currentReq.consumerId
      ? { id: currentReq.consumerId }
      : { $or: [{ mobile: currentReq.phone }, { email: currentReq.email }] };

    const matchedConsumer = await Consumer.findOne(consumerFilter);
    const consumerId = matchedConsumer?.id || currentReq.consumerId;

    const oldLimit = Number(currentReq.creditLimitApproved || matchedConsumer?.creditLimit || 50000);
    const oldLtvPercent = normalizeLtvPercent(
      currentReq.ltvLimitPercent ?? currentReq.itvLimitPercent ?? matchedConsumer?.ltvLimitPercent ?? matchedConsumer?.itvLimitPercent,
      100
    );

    const limitNum = creditLimit !== undefined && creditLimit !== null ? Number(creditLimit) : oldLimit;
    if (!limitNum || isNaN(limitNum) || limitNum <= 0) {
      return res.status(400).json({ error: 'Valid credit limit greater than ₹0 is required.' });
    }
    const rawNewLtv = ltvLimitPercent ?? itvLimitPercent;
    const newLtvPercent =
      rawNewLtv !== undefined && rawNewLtv !== null
        ? normalizeLtvPercent(rawNewLtv, oldLtvPercent)
        : oldLtvPercent;

    const newUsableLimit = calculateUsableLtvLimit(limitNum, newLtvPercent);

    // Detect how much still should be paid across active EMI plans and prevent reducing usable LTV cap below that
    if (consumerId) {
      const activePlans = await DuesPlan.find({ consumerId, status: 'active' });
      const currentOutstanding = activePlans.reduce((sum, p) => sum + (p.outstandingAmount || 0), 0);

      if (newUsableLimit < currentOutstanding) {
        const minLimitForCurrentLtv = Math.ceil((currentOutstanding * 100) / newLtvPercent);
        return res.status(400).json({
          error: `Cannot reduce usable LTV limit to ₹${newUsableLimit.toLocaleString('en-IN')} (${newLtvPercent}% of ₹${limitNum.toLocaleString('en-IN')}). The customer currently has ₹${currentOutstanding.toLocaleString('en-IN')} in active utilized EMI debt (${activePlans.length} active plan${activePlans.length === 1 ? '' : 's'}) that still must be paid.`,
          currentOutstanding,
          activePlansCount: activePlans.length,
          minAllowedUsableLimit: currentOutstanding,
          minAllowedLimit: minLimitForCurrentLtv,
        });
      }
    }

    const updated = await CardRequest.findOneAndUpdate(
      { id: req.params.id },
      {
        $set: {
          creditLimitApproved: limitNum,
          ltvLimitPercent: newLtvPercent,
          itvLimitPercent: newLtvPercent,
          adminRemarks:
            remarks ||
            `Card limit updated to ₹${limitNum.toLocaleString('en-IN')} with ${newLtvPercent}% LTV Limit (Usable: ₹${newUsableLimit.toLocaleString('en-IN')})`,
        },
      },
      { new: true }
    );

    // Update matching consumer
    if (consumerId) {
      await Consumer.updateOne({ id: consumerId }, {
        $set: { creditLimit: limitNum, ltvLimitPercent: newLtvPercent, itvLimitPercent: newLtvPercent },
      });

      const updatedConsumer = await Consumer.findOne({ id: consumerId });
      if (updatedConsumer) {
        emitConsumerUpdated(updatedConsumer);

        const notif = await AppNotification.create({
          id: `notif_${Date.now().toString(36)}`,
          consumerId: updatedConsumer.id,
          title: 'Privilege Card Limit & LTV Updated',
          message: `Your AKR EMI Privilege Card limit is now ₹${limitNum.toLocaleString('en-IN')} with ${newLtvPercent}% LTV Limit (Usable purchase limit: ₹${newUsableLimit.toLocaleString('en-IN')}).`,
          type: 'balance_update',
          read: false,
        });
        emitNotification(updatedConsumer.id, notif);
      }
    }

    await logActivity(
      'Admin',
      'CARD_LIMIT_ADJUSTED',
      updated.consumerId || 'new',
      updated.fullName,
      `₹${oldLimit} (${oldLtvPercent}% LTV)`,
      `₹${limitNum} (${newLtvPercent}% LTV)`
    );

    return res.json({
      success: true,
      cardRequest: updated,
      creditLimit: limitNum,
      ltvLimitPercent: newLtvPercent,
      itvLimitPercent: newLtvPercent,
      usableCreditLimit: newUsableLimit,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 11. Activity Logs
router.get('/activity-log', async (req, res) => {
  try {
    const logs = await ActivityLog.find().sort({ createdAt: -1 }).limit(100);
    return res.json(logs);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 12. App Notifications
router.get('/notifications', async (req, res) => {
  try {
    const notifs = await AppNotification.find().sort({ createdAt: -1 });
    return res.json(notifs);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/notifications', async (req, res) => {
  try {
    const id = `notif_${Date.now().toString(36)}`;
    const newNotif = await AppNotification.create({
      id,
      consumerId: req.body.consumerId || null,
      title: req.body.title,
      message: req.body.message,
      type: req.body.type || 'general',
      read: false,
    });

    if (newNotif.consumerId) {
      emitNotification(newNotif.consumerId, newNotif);
    } else {
      emitNotification(null, newNotif);
    }

    return res.status(201).json(newNotif);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 13. Registered Users Directory & Card Application Tracking
router.get('/users', async (req, res) => {
  try {
    const consumers = await Consumer.find().sort({ createdAt: -1 });
    const cardRequests = await CardRequest.find();
    const invites = await AppNotification.find({ type: 'card_invite' });

    const requestsByConsumer = new Map();
    cardRequests.forEach((r) => {
      if (r.consumerId) requestsByConsumer.set(r.consumerId, r);
      if (r.phone) requestsByConsumer.set(r.phone, r);
      if (r.email) requestsByConsumer.set(r.email.toLowerCase(), r);
    });

    const invitesByConsumer = new Map();
    invites.forEach((inv) => {
      if (inv.consumerId) {
        invitesByConsumer.set(inv.consumerId, inv);
      }
    });

    const result = consumers.map((c) => {
      const cObj = c.toObject();
      const matchedRequest =
        requestsByConsumer.get(c.id) ||
        requestsByConsumer.get(c.mobile) ||
        (c.email ? requestsByConsumer.get(c.email.toLowerCase()) : null);

      let effectiveCardStatus = c.cardStatus || 'not_applied';
      if (c.cardApproved) {
        effectiveCardStatus = 'approved';
      } else if (matchedRequest) {
        effectiveCardStatus = matchedRequest.status;
      }

      const invite = invitesByConsumer.get(c.id);

      return {
        ...cObj,
        cardStatus: effectiveCardStatus,
        hasApplied: effectiveCardStatus !== 'not_applied',
        cardRequestId: matchedRequest?.id,
        inviteSent: Boolean(invite),
        inviteSentAt: invite ? invite.createdAt : null,
      };
    });

    return res.json(result);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 14. Send EMI Card Request / Invite to user
router.post('/users/:id/send-card-invite', async (req, res) => {
  try {
    const consumer = await Consumer.findOne({ id: req.params.id });
    if (!consumer) {
      return res.status(404).json({ error: 'User not found' });
    }

    const { customMessage } = req.body;
    const id = `notif_${Date.now().toString(36)}`;
    const title = 'Exclusive Invitation: Enable Your AKR EMI Privilege Card';
    const message =
      customMessage ||
      `Hi ${consumer.name}, you are pre-qualified for the AKR EMI Privilege Card with 0% interest on store purchases. Tap to complete your card application now!`;

    const newNotif = await AppNotification.create({
      id,
      consumerId: consumer.id,
      title,
      message,
      type: 'card_invite',
      read: false,
    });

    await logActivity(
      'Admin',
      'SEND_CARD_INVITE',
      consumer.id,
      consumer.name,
      consumer.cardStatus || 'not_applied',
      'Sent EMI card enable request notification'
    );

    return res.status(201).json({
      success: true,
      message: `EMI Card invitation sent to ${consumer.name}`,
      notification: newNotif,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
