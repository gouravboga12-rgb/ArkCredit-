import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  CheckCircle2,
  AlertTriangle,
  IndianRupee,
  X,
  UserCheck,
  ShieldCheck,
} from 'lucide-react';
import { adminApi } from '../../core/api';
import { useStore } from '../../store';
import { broadcastLocalRealtimeEvent } from '../../core/realtime/socket';
import { Consumer, DuesPlan, PaymentMode } from '../../core/types';
import { formatCurrency, formatDisplayDate } from '../../core/formatters';
import { calculatePlanOverdue } from '../../core/domain';
import { Modal } from '../ui';

interface MarkPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  consumers: Consumer[];
  initialConsumerId?: string;
  initialPlanId?: string;
  onSuccess?: (message: string) => void;
}

export const MarkPaymentModal: React.FC<MarkPaymentModalProps> = ({
  isOpen,
  onClose,
  consumers,
  initialConsumerId = '',
  initialPlanId = '',
  onSuccess,
}) => {
  const adminSession = useStore((state) => state.adminSession);
  const [consumerSearch, setConsumerSearch] = useState('');
  const [selectedConsumerId, setSelectedConsumerId] = useState(initialConsumerId);
  const [consumerPlans, setConsumerPlans] = useState<DuesPlan[]>([]);
  const [loadingPlans, setLoadingPlans] = useState(false);

  const [selectedPlanId, setSelectedPlanId] = useState(initialPlanId);
  const [amount, setAmount] = useState<number>(0);
  const [mode, setMode] = useState<PaymentMode>('CASH');
  const [reference, setReference] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [formError, setFormError] = useState<string | null>(null);

  // Two-step confirmation dialog state
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const selectedConsumer = useMemo(
    () => consumers.find((c) => c.id === selectedConsumerId) || null,
    [consumers, selectedConsumerId]
  );

  const selectedPlan = useMemo(
    () => consumerPlans.find((p) => p.id === selectedPlanId) || null,
    [consumerPlans, selectedPlanId]
  );

  const filteredConsumers = useMemo(() => {
    const q = consumerSearch.trim().toLowerCase();
    const list = consumers.filter((c) => c.cardApproved || (c.activePlansCount || 0) > 0 || !q);
    if (!q) return list.slice(0, 8);
    return consumers
      .filter(
        (c) =>
          (c.name || '').toLowerCase().includes(q) ||
          (c.mobile || '').toLowerCase().includes(q) ||
          (c.accountNumber || '').toLowerCase().includes(q) ||
          (c.email || '').toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [consumers, consumerSearch]);

  const loadConsumerPlans = async (cId: string, preferredPlanId?: string) => {
    if (!cId) {
      setConsumerPlans([]);
      setSelectedPlanId('');
      return;
    }
    try {
      setLoadingPlans(true);
      const dues = await adminApi.getConsumerDues(cId);
      const active = (dues || []).filter((d) => d.status === 'active');
      setConsumerPlans(active);
      const chosen =
        (preferredPlanId && active.find((p) => p.id === preferredPlanId)) || active[0] || null;
      if (chosen) {
        setSelectedPlanId(chosen.id);
        const overdue = calculatePlanOverdue(chosen);
        const defaultAmt = overdue.isOverdue
          ? overdue.mandatoryOverduePayable
          : chosen.emiAmount > 0
            ? chosen.emiAmount
            : chosen.outstandingAmount;
        setAmount(defaultAmt);
      } else {
        setSelectedPlanId('');
        setAmount(0);
      }
    } catch (err) {
      console.error('Failed to load consumer dues plans:', err);
      setConsumerPlans([]);
    } finally {
      setLoadingPlans(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setFormError(null);
      setIsConfirmOpen(false);
      setConsumerSearch('');
      setMode('CASH');
      setReference(`ADM-${Date.now().toString().slice(-6)}`);
      setDate(new Date().toISOString().slice(0, 10));
      setSelectedConsumerId(initialConsumerId || '');
      if (initialConsumerId) {
        loadConsumerPlans(initialConsumerId, initialPlanId);
      } else {
        setConsumerPlans([]);
        setSelectedPlanId('');
        setAmount(0);
      }
    }
  }, [isOpen, initialConsumerId, initialPlanId]);

  const handleSelectConsumer = (c: Consumer) => {
    setSelectedConsumerId(c.id);
    setConsumerSearch('');
    setFormError(null);
    loadConsumerPlans(c.id);
  };

  const handleSelectPlan = (planId: string) => {
    setSelectedPlanId(planId);
    const plan = consumerPlans.find((p) => p.id === planId);
    if (plan) {
      const overdue = calculatePlanOverdue(plan);
      setAmount(
        overdue.isOverdue
          ? overdue.mandatoryOverduePayable
          : plan.emiAmount > 0
            ? plan.emiAmount
            : plan.outstandingAmount
      );
    }
  };

  const overdueInfo = useMemo(
    () => (selectedPlan ? calculatePlanOverdue(selectedPlan) : null),
    [selectedPlan]
  );

  const lateFeeOnPlan = Math.max(0, Number(selectedPlan?.overdueAmount) || 0);
  const fullWithFee = selectedPlan
    ? Math.max(0, (Number(selectedPlan.outstandingAmount) || 0) + lateFeeOnPlan)
    : 0;
  const oneWeekWithFee = selectedPlan
    ? Math.min(fullWithFee, (Number(selectedPlan.emiAmount) || Number(selectedPlan.outstandingAmount) || 0) + lateFeeOnPlan)
    : 0;

  const lateFeeCovered = Math.min(Number(amount) || 0, lateFeeOnPlan);
  const emiPrincipalApplied = Math.max(0, (Number(amount) || 0) - lateFeeCovered);

  const handleRequestConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!selectedConsumerId) {
      setFormError('Please search and select a customer/member first.');
      return;
    }
    if (!selectedPlanId || !selectedPlan) {
      setFormError('Please select an active EMI / Dues plan.');
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setFormError('Payment amount must be greater than ₹0.');
      return;
    }
    if (Number(amount) > fullWithFee) {
      setFormError(`Amount cannot exceed total payable (${formatCurrency(fullWithFee)} including late fee).`);
      return;
    }
    if (!reference.trim() || reference.trim().length < 3) {
      setFormError('Please enter a valid receipt / UTR / reference note (min 3 characters).');
      return;
    }
    setIsConfirmOpen(true);
  };

  const handleConfirmedSubmit = async () => {
    if (!selectedConsumerId || !selectedPlanId) return;
    try {
      setIsSubmitting(true);
      setFormError(null);
      const numAmt = Number(amount);

      await adminApi.recordOfflinePayment({
        consumerId: selectedConsumerId,
        planId: selectedPlanId,
        amount: numAmt,
        mode,
        reference: reference.trim(),
        date,
        adminName: adminSession?.admin?.name || 'Admin',
      });

      broadcastLocalRealtimeEvent('PAYMENT_RECEIVED', {
        consumerId: selectedConsumerId,
        amount: numAmt,
      });
      broadcastLocalRealtimeEvent('DUES_UPDATED', {
        consumerId: selectedConsumerId,
        planId: selectedPlanId,
      });

      const msg = `Marked ${formatCurrency(numAmt)} as PAID (${mode}) for ${selectedConsumer?.name || 'Customer'} — ${selectedPlan?.title || 'Plan'}`;
      setIsConfirmOpen(false);
      onClose();
      if (onSuccess) onSuccess(msg);
    } catch (err: any) {
      setIsConfirmOpen(false);
      setFormError(err.message || 'Failed to mark payment as paid');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Mark Payment as Paid (Separate / Offline Settlement)"
        maxWidth="lg"
        zIndexClass="z-[120]"
      >
        <form onSubmit={handleRequestConfirm} className="space-y-4 text-left text-xs">
          {formError && (
            <div className="p-3 rounded-xl bg-red-950/60 border border-red-800/60 text-xs text-red-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-400" />
              <span>{formError}</span>
            </div>
          )}

          {/* Step 1: Search & Select Customer/Employee */}
          <div className="space-y-2">
            <label className="block text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
              1. Search Customer / Member *
            </label>

            {selectedConsumer && !consumerSearch ? (
              <div className="p-3 rounded-xl bg-[#18181D] border border-akr-gold/50 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-akr-gold/20 text-akr-gold font-bold flex items-center justify-center">
                    <UserCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-bold text-white text-sm">{selectedConsumer.name}</div>
                    <div className="text-[11px] text-zinc-400 font-mono">
                      {selectedConsumer.accountNumber} • {selectedConsumer.mobile}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedConsumerId('');
                    setConsumerPlans([]);
                    setSelectedPlanId('');
                    setAmount(0);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] font-semibold cursor-pointer"
                >
                  Change User
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={consumerSearch}
                    onChange={(e) => setConsumerSearch(e.target.value)}
                    placeholder="Search by customer name, mobile number, or AKR account ID..."
                    className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl pl-9 pr-8 py-2.5 text-xs outline-none focus:border-akr-gold"
                    autoFocus
                  />
                  {consumerSearch && (
                    <button
                      type="button"
                      onClick={() => setConsumerSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="max-h-44 overflow-y-auto rounded-xl border border-zinc-800 bg-[#121215] divide-y divide-zinc-800/80">
                  {filteredConsumers.length > 0 ? (
                    filteredConsumers.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleSelectConsumer(c)}
                        className="w-full p-2.5 flex items-center justify-between text-left hover:bg-zinc-800/60 transition-colors cursor-pointer"
                      >
                        <div>
                          <div className="font-bold text-white text-xs">{c.name}</div>
                          <div className="text-[10px] text-zinc-400 font-mono">
                            {c.accountNumber} • {c.mobile}
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-[11px] font-bold text-akr-gold block">
                            {formatCurrency(c.totalOutstanding || 0)} due
                          </span>
                          <span className="text-[10px] text-zinc-500 font-mono">
                            {c.activePlansCount || 0} active plan(s)
                          </span>
                        </div>
                      </button>
                    ))
                  ) : (
                    <div className="p-4 text-center text-zinc-500 text-xs">
                      No customer matched "{consumerSearch}"
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Plan Selection */}
          {selectedConsumerId && (
            <div className="space-y-2">
              <label className="block text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                2. Select Active EMI / Dues Plan *
              </label>

              {loadingPlans ? (
                <div className="p-3 rounded-xl bg-zinc-900 text-zinc-400 text-xs">Loading active plans...</div>
              ) : consumerPlans.length === 0 ? (
                <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 text-xs">
                  This customer has no active unpaid EMI plans.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {consumerPlans.map((dp) => {
                    const dpOverdue = calculatePlanOverdue(dp);
                    const isSelected = dp.id === selectedPlanId;
                    return (
                      <button
                        key={dp.id}
                        type="button"
                        onClick={() => handleSelectPlan(dp.id)}
                        className={`w-full p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-akr-gold/10 border-akr-gold text-white'
                            : 'bg-[#18181D] border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-xs flex items-center gap-1.5">
                              <span>{dp.title}</span>
                              <span className="font-mono text-[10px] text-zinc-400">({dp.referenceNumber})</span>
                              {dpOverdue.isOverdue && (
                                <span className="px-1.5 py-0.2 rounded bg-red-500/20 text-red-300 border border-red-500/40 text-[9px] font-bold">
                                  {dpOverdue.missedWeeks} wk delayed
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-zinc-400 mt-0.5 font-mono">
                              EMI: {formatCurrency(dp.emiAmount)}/wk • Remaining: {dp.remainingEmis}/{dp.totalEmis} wks
                              {dp.nextEmiDate ? ` • Next Due: ${formatDisplayDate(dp.nextEmiDate)}` : ''}
                              {Number(dp.partialEmiPaid) > 0 ? ` • Paid Partially: ${formatCurrency(dp.partialEmiPaid)}` : ''}
                            </div>
                          </div>
                          <div className="text-right">
                            <span className="font-bold text-akr-gold block">{formatCurrency(dp.outstandingAmount)}</span>
                            {Number(dp.overdueAmount) > 0 && (
                              <span className="text-[10px] text-red-400 font-semibold block">
                                +{formatCurrency(dp.overdueAmount)} Late Fee
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Step 3: Payment Amount Presets & Mode */}
          {selectedPlan && (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                    3. Payment Amount & Quick Presets (₹) *
                  </label>
                  {lateFeeOnPlan > 0 && (
                    <span className="text-[10px] font-bold text-red-400">
                      Includes {formatCurrency(lateFeeOnPlan)} Late Fee
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {overdueInfo?.isOverdue && (
                    <button
                      type="button"
                      onClick={() => setAmount(overdueInfo.mandatoryOverduePayable)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-all ${
                        amount === overdueInfo.mandatoryOverduePayable
                          ? 'bg-red-500 text-white border-red-400'
                          : 'bg-red-950/40 text-red-300 border-red-500/40 hover:bg-red-900/50'
                      }`}
                    >
                      Overdue ({overdueInfo.missedWeeks} wk){lateFeeOnPlan > 0 ? ' + Fee' : ''}:{' '}
                      {formatCurrency(overdueInfo.mandatoryOverduePayable)}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setAmount(oneWeekWithFee)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-all ${
                      amount === oneWeekWithFee
                        ? 'bg-akr-gold text-black border-akr-gold'
                        : 'bg-zinc-800 text-zinc-200 border-zinc-700 hover:border-akr-gold'
                    }`}
                  >
                    1 EMI{lateFeeOnPlan > 0 ? ' + Fee' : ''}: {formatCurrency(oneWeekWithFee)}
                  </button>

                  <button
                    type="button"
                    onClick={() => setAmount(fullWithFee)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-all ${
                      amount === fullWithFee
                        ? 'bg-emerald-500 text-black border-emerald-400'
                        : 'bg-zinc-800 text-emerald-300 border-zinc-700 hover:border-emerald-400'
                    }`}
                  >
                    Full Settlement{lateFeeOnPlan > 0 ? ' + Fee' : ''}: {formatCurrency(fullWithFee)}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                      Amount Paid (₹) *
                    </label>
                    <div className="relative">
                      <IndianRupee className="w-3.5 h-3.5 text-akr-gold absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={amount ? String(amount) : ''}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/[^0-9]/g, '');
                          setAmount(digits ? Number(digits) : 0);
                        }}
                        placeholder="Enter exact amount"
                        className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl pl-8 pr-3 py-2 text-xs font-mono font-bold outline-none focus:border-akr-gold"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                      Payment Mode *
                    </label>
                    <select
                      value={mode}
                      onChange={(e) => setMode(e.target.value as PaymentMode)}
                      className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl p-2 text-xs outline-none focus:border-akr-gold"
                    >
                      <option value="CASH">Cash Receipt</option>
                      <option value="UPI">UPI / GPay / PhonePe (Separate)</option>
                      <option value="BANK_TRANSFER">Direct Bank Transfer / IMPS</option>
                      <option value="CHEQUE">Cheque</option>
                      <option value="CARD">Card Swipe</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                      Receipt / UTR / Notes *
                    </label>
                    <input
                      type="text"
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      placeholder="e.g. Paid Cash at Store / GPay UTR"
                      className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3 py-2 text-xs outline-none focus:border-akr-gold"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                      Payment Date *
                    </label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3 py-2 text-xs outline-none focus:border-akr-gold"
                      required
                    />
                  </div>
                </div>

                {/* Live Settlement Preview */}
                {amount > 0 && (
                  <div className="p-2.5 rounded-xl bg-black/50 border border-zinc-800 text-[11px] font-mono flex flex-wrap items-center justify-between gap-2 text-zinc-300">
                    <span>Late Fee Settled: <strong className="text-red-400">{formatCurrency(lateFeeCovered)}</strong></span>
                    <span>Applied to EMI Dues: <strong className="text-emerald-400">{formatCurrency(emiPrincipalApplied)}</strong></span>
                    {overdueInfo?.isOverdue && (
                      <span>
                        Overdue Left:{' '}
                        <strong className="text-amber-400">
                          {formatCurrency(Math.max(0, overdueInfo.overdueEmiTotal - emiPrincipalApplied))}
                        </strong>
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-akr-gold hover:bg-amber-400 text-black font-bold flex items-center gap-1.5 cursor-pointer shadow-md"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Mark Payment as Done</span>
                </button>
              </div>
            </>
          )}
        </form>
      </Modal>

      {/* Explicit Confirmation Modal Before Updating */}
      {isConfirmOpen && selectedConsumer && selectedPlan && (
        <Modal
          isOpen={isConfirmOpen}
          onClose={() => !isSubmitting && setIsConfirmOpen(false)}
          title="Confirm Mark Payment as Paid"
          maxWidth="sm"
          zIndexClass="z-[130]"
        >
          <div className="space-y-4 text-left text-xs">
            <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/50 flex items-start gap-2.5">
              <ShieldCheck className="w-5 h-5 text-akr-gold flex-shrink-0 mt-0.5" />
              <div>
                <h4 className="font-bold text-white text-sm">Are you sure you want to mark this payment as done?</h4>
                <p className="text-[11px] text-zinc-300 mt-0.5">
                  Pressing <strong>Okay, Mark Paid</strong> will update the customer's balance and record this receipt immediately. Press <strong>Cancel</strong> to abort without changes.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#141418] border border-zinc-800 space-y-1.5 font-mono text-[11px]">
              <div className="flex justify-between">
                <span className="text-zinc-400">Customer:</span>
                <strong className="text-white">{selectedConsumer.name} ({selectedConsumer.mobile})</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">EMI Plan:</span>
                <span className="text-zinc-200">{selectedPlan.title} ({selectedPlan.referenceNumber})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">Payment Mode:</span>
                <span className="text-white uppercase">{mode}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">Receipt / Ref:</span>
                <span className="text-zinc-200">{reference}</span>
              </div>
              {lateFeeCovered > 0 && (
                <div className="flex justify-between">
                  <span className="text-zinc-400">Late Fee Included:</span>
                  <span className="text-red-400 font-bold">{formatCurrency(lateFeeCovered)}</span>
                </div>
              )}
              <div className="flex justify-between pt-1.5 border-t border-zinc-800 text-xs">
                <span className="text-zinc-300 font-bold">Total Amount Paid:</span>
                <strong className="text-emerald-400 text-sm">{formatCurrency(amount)}</strong>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setIsConfirmOpen(false)}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleConfirmedSubmit}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-md disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isSubmitting ? 'Marking Paid...' : 'Okay, Mark Paid'}</span>
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};
