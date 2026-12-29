const DuesPlan = require('../models/DuesPlan');
const AppNotification = require('../models/AppNotification');
const { calculatePlanOverdue } = require('./overdueService');
const { emitNotification } = require('./socketService');

function getISTDateParts(ref = new Date()) {
  const istKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ref);

  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hour12: false,
  }).format(ref);

  const tomorrow = new Date(ref);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(tomorrow);

  return {
    todayKey: istKey,
    tomorrowKey,
    istHour: Number(hourStr) || 0,
  };
}

/**
 * Scans active DuesPlans and sends deduplicated daily reminders for:
 * - Due Tomorrow (nextEmiDate === tomorrowKey)
 * - Due Today (nextEmiDate === todayKey)
 * - Overdue / Left Unpaid (overdueInfo.isOverdue)
 */
async function runDailyReminderSweep(forceRun = false) {
  try {
    const { todayKey, tomorrowKey, istHour } = getISTDateParts();
    // Run automated sweep at/after 09:00 AM IST unless manually triggered
    if (!forceRun && istHour < 9) {
      return { skipped: true, reason: 'Before 09:00 AM IST' };
    }

    const activePlans = await DuesPlan.find({
      status: { $nin: ['completed', 'closed'] },
      outstandingAmount: { $gt: 0 },
    }).lean();

    let createdCount = 0;

    for (const plan of activePlans) {
      const overdue = calculatePlanOverdue(plan);
      let kind = null;
      let title = '';
      let message = '';
      let type = 'emi_reminder';

      if (overdue.isOverdue) {
        kind = 'overdue';
        type = 'overdue_alert';
        const feeText = overdue.lateFee > 0 ? ` + ₹${overdue.lateFee.toLocaleString('en-IN')} late fee` : '';
        title = `Overdue EMI Reminder — ${plan.title}`;
        message = `You have ${overdue.missedWeeks} missed week(s) (₹${overdue.overdueEmiTotal.toLocaleString('en-IN')}${feeText} = ₹${overdue.mandatoryOverduePayable.toLocaleString('en-IN')} total due). Please clear your payment to avoid extra penalties.`;
      } else if (plan.nextEmiDate === tomorrowKey) {
        kind = 'due_tomorrow';
        title = `EMI Payment Due Tomorrow — ${plan.title}`;
        message = `Reminder: Your weekly EMI of ₹${Number(plan.emiAmount || plan.outstandingAmount).toLocaleString('en-IN')} for ${plan.title} is due tomorrow (${tomorrowKey}). Pay on time to stay clear.`;
      } else if (plan.nextEmiDate === todayKey) {
        kind = 'due_today';
        title = `EMI Payment Due Today — ${plan.title}`;
        message = `Reminder: Your weekly EMI of ₹${Number(plan.emiAmount || plan.outstandingAmount).toLocaleString('en-IN')} for ${plan.title} is due today (${todayKey}).`;
      }

      if (!kind) continue;

      // Daily deduplication ID ensures max 1 reminder per plan per kind per IST day
      const dedupId = `rem_${todayKey}_${plan.id}_${kind}`;
      const exists = await AppNotification.findOne({ id: dedupId }).lean();
      if (exists) continue;

      const notif = await AppNotification.create({
        id: dedupId,
        consumerId: plan.consumerId,
        title,
        message,
        type,
        read: false,
        createdAt: new Date().toISOString(),
      });

      emitNotification(plan.consumerId, notif);
      createdCount += 1;
    }

    return { skipped: false, todayKey, remindersCreated: createdCount };
  } catch (err) {
    console.warn('[ReminderScheduler] Sweep failed:', err.message);
    return { error: err.message };
  }
}

let intervalHandle = null;

function startReminderScheduler() {
  if (intervalHandle) return;
  // Initial check 15s after boot, then every 60 minutes
  setTimeout(() => runDailyReminderSweep(false), 15000);
  intervalHandle = setInterval(() => runDailyReminderSweep(false), 60 * 60 * 1000);
  console.log('[ReminderScheduler] Daily EMI due/overdue reminder job active (checks hourly after 9 AM IST)');
}

module.exports = {
  runDailyReminderSweep,
  startReminderScheduler,
};
