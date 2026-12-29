/**
 * Central Data Store (Zustand)
 * Acts as the mock database backing the REST API handlers (MSW).
 * Both Consumer and Admin sides share this persisted store.
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import {
  Consumer,
  AdminUser,
  PlanType,
  DuesPlan,
  Payment,
  CardType,
  AppNotification,
  ActivityLog,
  ConsumerSession,
  AdminSession,
  PaymentResult,
  PaymentMode,
  CardRequest,
} from '../core/types';
import {
  INITIAL_CONSUMERS,
  INITIAL_ADMIN_USERS,
  INITIAL_PLAN_TYPES,
  INITIAL_DUES_PLANS,
  INITIAL_PAYMENTS,
  INITIAL_CARD_TYPES,
  INITIAL_NOTIFICATIONS,
  INITIAL_ACTIVITY_LOGS,
  INITIAL_CARD_REQUESTS,
} from '../mocks/seedData';
import { applyPaymentToPlan, allocatePayAllAmount, calculatePlanOverdue } from '../core/domain';

interface StoreState {
  // Collections
  consumers: Consumer[];
  adminUsers: AdminUser[];
  planTypes: PlanType[];
  duesPlans: DuesPlan[];
  payments: Payment[];
  cardTypes: CardType[];
  cardRequests: CardRequest[];
  notifications: AppNotification[];
  activityLogs: ActivityLog[];

  // Sessions (separate keys)
  consumerSession: ConsumerSession | null;
  adminSession: AdminSession | null;

  // Dev flags
  simulateNetworkError: boolean;
  latencyMs: number;

  // Actions
  resetDemoData: () => void;
  setSimulateNetworkError: (val: boolean) => void;

  // Auth actions
  setConsumerSession: (session: ConsumerSession | null) => void;
  setAdminSession: (session: AdminSession | null) => void;

  // Consumer operations
  updateConsumerProfile: (consumerId: string, updates: Partial<Consumer>) => Consumer | null;
  addConsumer: (consumer: Omit<Consumer, 'id' | 'createdAt'>) => Consumer;
  updateConsumerByAdmin: (consumerId: string, updates: Partial<Consumer>, adminName: string) => Consumer | null;
  deleteConsumerByAdmin: (consumerId: string, adminName: string) => boolean;

  // Plan Type operations
  addPlanType: (pt: Omit<PlanType, 'id'>, adminName: string) => PlanType;
  updatePlanType: (id: string, updates: Partial<PlanType>, adminName: string) => PlanType | null;
  deletePlanType: (id: string, adminName: string) => boolean;

  // Dues Plan operations
  addDuesPlan: (plan: Omit<DuesPlan, 'id' | 'createdAt' | 'updatedAt'>, adminName: string) => DuesPlan;
  updateDuesPlan: (id: string, updates: Partial<DuesPlan>, adminName: string) => DuesPlan | null;
  deleteDuesPlan: (id: string, adminName: string) => boolean;
  bulkUpsertDuesPlans: (
    rows: Array<{
      accountNumber: string;
      planType: string;
      planReference: string;
      outstanding: number;
      principal: number;
      interest: number;
      processingFee: number;
      emiAmount: number;
      nextEmiDate: string;
      totalEmis: number;
      remainingEmis: number;
      tenureMonths: number;
    }>,
    adminName: string
  ) => { successCount: number; errors: string[] };
  setPlanOverdueFee: (
    planId: string,
    overdueAmount: number,
    missedWeeks: number,
    remarks: string,
    adminName: string
  ) => DuesPlan | null;

  // Payment operations
  executePayment: (
    consumerId: string,
    planId: string | 'all',
    amount: number,
    mode: PaymentMode,
    source?: 'online' | 'offline',
    customRef?: string
  ) => PaymentResult;

  // Card Type operations
  addCardType: (card: Omit<CardType, 'id'>, adminName: string) => CardType;
  updateCardType: (id: string, updates: Partial<CardType>, adminName: string) => CardType | null;
  deleteCardType: (id: string, adminName: string) => boolean;

  // Card Request operations
  addCardRequest: (req: Omit<CardRequest, 'id' | 'referenceNumber' | 'status' | 'createdAt' | 'updatedAt'>) => CardRequest;
  updateCardRequestStatus: (
    id: string,
    status: 'approved' | 'rejected',
    adminName: string,
    remarks?: string,
    creditLimit?: number
  ) => CardRequest | null;

  // Notification operations
  sendNotification: (
    notif: Omit<AppNotification, 'id' | 'createdAt' | 'read'>,
    adminName?: string
  ) => AppNotification;
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: (consumerId: string) => void;
  deleteNotification: (id: string) => void;
  clearAllNotifications: (consumerId?: string) => void;

  // Activity Log
  logActivity: (entry: Omit<ActivityLog, 'id' | 'createdAt'>) => void;
}

export const useStore = create<StoreState>()(
  persist(
    (set, get) => ({
      consumers: INITIAL_CONSUMERS,
      adminUsers: INITIAL_ADMIN_USERS,
      planTypes: INITIAL_PLAN_TYPES,
      duesPlans: INITIAL_DUES_PLANS,
      payments: INITIAL_PAYMENTS,
      cardTypes: INITIAL_CARD_TYPES,
      cardRequests: INITIAL_CARD_REQUESTS,
      notifications: INITIAL_NOTIFICATIONS,
      activityLogs: INITIAL_ACTIVITY_LOGS,

      consumerSession: null,
      adminSession: null,

      simulateNetworkError: false,
      latencyMs: 350,

      resetDemoData: () => {
        set({
          consumers: INITIAL_CONSUMERS,
          adminUsers: INITIAL_ADMIN_USERS,
          planTypes: INITIAL_PLAN_TYPES,
          duesPlans: INITIAL_DUES_PLANS,
          payments: INITIAL_PAYMENTS,
          cardTypes: INITIAL_CARD_TYPES,
          cardRequests: INITIAL_CARD_REQUESTS,
          notifications: INITIAL_NOTIFICATIONS,
          activityLogs: INITIAL_ACTIVITY_LOGS,
          consumerSession: null,
          adminSession: null,
        });
        // Clear explicit session keys from storage
        localStorage.removeItem('akr_consumer_session');
        localStorage.removeItem('akr_admin_session');
      },

      setSimulateNetworkError: (val) => set({ simulateNetworkError: val }),

      setConsumerSession: (session) => {
        set({ consumerSession: session });
        if (session) {
          localStorage.setItem('akr_consumer_session', JSON.stringify(session));
        } else {
          localStorage.removeItem('akr_consumer_session');
        }
      },

      setAdminSession: (session) => {
        set({ adminSession: session });
        if (session) {
          localStorage.setItem('akr_admin_session', JSON.stringify(session));
        } else {
          localStorage.removeItem('akr_admin_session');
        }
      },

      updateConsumerProfile: (consumerId, updates) => {
        const { consumers, consumerSession, cardRequests } = get();
        const index = consumers.findIndex((c) => c.id === consumerId);

        let updatedConsumer: Consumer | null = null;
        let newConsumers = consumers;

        if (index !== -1) {
          updatedConsumer = { ...consumers[index], ...updates };
          newConsumers = [...consumers];
          newConsumers[index] = updatedConsumer;
        }

        // Also update consumer in consumerSession if active
        let newSession = consumerSession;
        if (
          consumerSession &&
          (consumerSession.consumer.id === consumerId ||
            (updates.mobile && consumerSession.consumer.mobile === updates.mobile))
        ) {
          const merged = { ...consumerSession.consumer, ...updates };
          newSession = { ...consumerSession, consumer: merged };
          updatedConsumer = merged;
          try {
            localStorage.setItem('akr_consumer_session', JSON.stringify(newSession));
            localStorage.setItem('akr_consumer_profile', JSON.stringify(merged));
          } catch (e) {
            // ignore storage quota error
          }
        }

        // Keep cardRequests limit & LTV % in sync if creditLimit or ltvLimitPercent/itvLimitPercent changed
        let newCardRequests = cardRequests;
        const nextLtv = updates.ltvLimitPercent ?? updates.itvLimitPercent;
        if (updates.creditLimit !== undefined || nextLtv !== undefined) {
          newCardRequests = cardRequests.map((r) =>
            r.consumerId === consumerId
              ? {
                  ...r,
                  ...(updates.creditLimit !== undefined
                    ? { creditLimitApproved: Number(updates.creditLimit) }
                    : {}),
                  ...(nextLtv !== undefined
                    ? { ltvLimitPercent: Number(nextLtv), itvLimitPercent: Number(nextLtv) }
                    : {}),
                }
              : r
          );
        }

        set({ consumers: newConsumers, consumerSession: newSession, cardRequests: newCardRequests });
        return updatedConsumer;
      },

      addConsumer: (consumerData) => {
        const id = `c_${Date.now()}`;
        const newConsumer: Consumer = {
          ...consumerData,
          id,
          createdAt: new Date().toISOString(),
          cardApproved: consumerData.cardApproved ?? false,
          cardStatus: consumerData.cardStatus ?? 'not_applied',
        };
        set((state) => ({ consumers: [newConsumer, ...state.consumers] }));
        return newConsumer;
      },

      updateConsumerByAdmin: (consumerId, updates, adminName) => {
        const { consumers } = get();
        const oldConsumer = consumers.find((c) => c.id === consumerId);
        if (!oldConsumer) return null;

        const updatedConsumer: Consumer = { ...oldConsumer, ...updates };
        const newConsumers = consumers.map((c) => (c.id === consumerId ? updatedConsumer : c));

        get().logActivity({
          adminUser: adminName,
          action: 'UPDATE_CONSUMER',
          consumerId,
          consumerName: updatedConsumer.name,
          oldValue: `Status: ${oldConsumer.status}, Email: ${oldConsumer.email}`,
          newValue: `Status: ${updatedConsumer.status}, Email: ${updatedConsumer.email}`,
        });

        // Also update consumer in consumerSession if active
        const { consumerSession } = get();
        let newSession = consumerSession;
        if (consumerSession && consumerSession.consumer.id === consumerId) {
          newSession = { ...consumerSession, consumer: updatedConsumer };
          localStorage.setItem('akr_consumer_session', JSON.stringify(newSession));
        }

        set({ consumers: newConsumers, consumerSession: newSession });
        return updatedConsumer;
      },

      deleteConsumerByAdmin: (consumerId, adminName) => {
        const { consumers } = get();
        const consumer = consumers.find((c) => c.id === consumerId);
        if (!consumer) return false;

        get().logActivity({
          adminUser: adminName,
          action: 'DELETE_CONSUMER',
          consumerId,
          consumerName: consumer.name,
          oldValue: `${consumer.name} (${consumer.accountNumber})`,
          newValue: 'DELETED',
        });

        set((state) => ({
          consumers: state.consumers.filter((c) => c.id !== consumerId),
          duesPlans: state.duesPlans.filter((p) => p.consumerId !== consumerId),
        }));
        return true;
      },

      addPlanType: (ptData, adminName) => {
        const id = `pt_${Date.now()}`;
        const newPt: PlanType = { ...ptData, id };

        get().logActivity({
          adminUser: adminName,
          action: 'ADD_PLAN_TYPE',
          consumerId: '-',
          consumerName: 'System Master Data',
          oldValue: '-',
          newValue: `${newPt.name} (${newPt.category})`,
        });

        set((state) => ({ planTypes: [...state.planTypes, newPt] }));
        return newPt;
      },

      updatePlanType: (id, updates, adminName) => {
        const { planTypes } = get();
        const oldPt = planTypes.find((p) => p.id === id);
        if (!oldPt) return null;

        const updatedPt = { ...oldPt, ...updates };
        get().logActivity({
          adminUser: adminName,
          action: 'UPDATE_PLAN_TYPE',
          consumerId: '-',
          consumerName: 'System Master Data',
          oldValue: `${oldPt.name} (enabled: ${oldPt.enabled})`,
          newValue: `${updatedPt.name} (enabled: ${updatedPt.enabled})`,
        });

        set((state) => ({
          planTypes: state.planTypes.map((p) => (p.id === id ? updatedPt : p)),
        }));
        return updatedPt;
      },

      deletePlanType: (id, adminName) => {
        const { planTypes } = get();
        const oldPt = planTypes.find((p) => p.id === id);
        if (!oldPt) return false;

        get().logActivity({
          adminUser: adminName,
          action: 'DELETE_PLAN_TYPE',
          consumerId: '-',
          consumerName: 'System Master Data',
          oldValue: `${oldPt.name} (${oldPt.category})`,
          newValue: 'Deleted',
        });

        set((state) => ({
          planTypes: state.planTypes.filter((p) => p.id !== id),
        }));
        return true;
      },

      addDuesPlan: (planData, adminName) => {
        const id = `plan_${Date.now()}`;
        const now = new Date().toISOString();
        const newPlan: DuesPlan = {
          ...planData,
          id,
          createdAt: now,
          updatedAt: now,
        };

        const consumer = get().consumers.find((c) => c.id === newPlan.consumerId);

        get().logActivity({
          adminUser: adminName,
          action: 'CREATE_DUES_PLAN',
          consumerId: newPlan.consumerId,
          consumerName: consumer?.name || 'Consumer',
          oldValue: '-',
          newValue: `${newPlan.title}: Outstanding ₹${newPlan.outstandingAmount}`,
        });

        // Trigger balance update notification for consumer
        get().sendNotification({
          consumerId: newPlan.consumerId,
          title: 'New Dues Plan Added',
          message: `A new plan "${newPlan.title}" with outstanding ₹${newPlan.outstandingAmount} has been registered to your account.`,
          type: 'balance_update',
        });

        set((state) => ({ duesPlans: [newPlan, ...state.duesPlans] }));
        return newPlan;
      },

      updateDuesPlan: (id, updates, adminName) => {
        const { duesPlans } = get();
        const oldPlan = duesPlans.find((p) => p.id === id);
        if (!oldPlan) return null;

        const updatedPlan: DuesPlan = {
          ...oldPlan,
          ...updates,
          updatedAt: new Date().toISOString(),
        };

        const consumer = get().consumers.find((c) => c.id === updatedPlan.consumerId);

        get().logActivity({
          adminUser: adminName,
          action: 'UPDATE_DUES_PLAN',
          consumerId: updatedPlan.consumerId,
          consumerName: consumer?.name || 'Consumer',
          oldValue: `Outstanding: ₹${oldPlan.outstandingAmount}, Next EMI: ${oldPlan.nextEmiDate}`,
          newValue: `Outstanding: ₹${updatedPlan.outstandingAmount}, Next EMI: ${updatedPlan.nextEmiDate}`,
        });

        // Balance update notification
        get().sendNotification({
          consumerId: updatedPlan.consumerId,
          title: 'Dues Plan Updated',
          message: `Your plan "${updatedPlan.title}" has been updated. Current outstanding: ₹${updatedPlan.outstandingAmount}. Next EMI date: ${updatedPlan.nextEmiDate}.`,
          type: 'balance_update',
        });

        set((state) => ({
          duesPlans: state.duesPlans.map((p) => (p.id === id ? updatedPlan : p)),
        }));
        return updatedPlan;
      },

      deleteDuesPlan: (id, adminName) => {
        const { duesPlans } = get();
        const plan = duesPlans.find((p) => p.id === id);
        if (!plan) return false;

        const consumer = get().consumers.find((c) => c.id === plan.consumerId);
        get().logActivity({
          adminUser: adminName,
          action: 'DELETE_DUES_PLAN',
          consumerId: plan.consumerId,
          consumerName: consumer?.name || 'Consumer',
          oldValue: `${plan.title} (₹${plan.outstandingAmount})`,
          newValue: 'DELETED',
        });

        set((state) => ({
          duesPlans: state.duesPlans.filter((p) => p.id !== id),
        }));
        return true;
      },

      bulkUpsertDuesPlans: (rows, adminName) => {
        const { consumers, planTypes, duesPlans } = get();
        let successCount = 0;
        const errors: string[] = [];

        const updatedPlans = [...duesPlans];

        rows.forEach((row, idx) => {
          const rowNum = idx + 2; // considering header is row 1
          const consumer = consumers.find((c) => c.accountNumber.trim() === row.accountNumber.trim());
          if (!consumer) {
            errors.push(`Row ${rowNum}: Account number "${row.accountNumber}" not found.`);
            return;
          }

          const pt = planTypes.find(
            (p) =>
              p.name.toLowerCase().trim() === row.planType.toLowerCase().trim() ||
              p.category.toLowerCase().trim() === row.planType.toLowerCase().trim()
          );

          if (!pt) {
            errors.push(`Row ${rowNum}: Unknown plan_type "${row.planType}".`);
            return;
          }

          if (!pt.enabled) {
            errors.push(`Row ${rowNum}: Plan type "${row.planType}" is disabled.`);
            return;
          }

          const existingIndex = updatedPlans.findIndex(
            (p) =>
              p.consumerId === consumer.id &&
              p.referenceNumber.toLowerCase().trim() === row.planReference.toLowerCase().trim()
          );

          const now = new Date().toISOString();

          if (existingIndex !== -1) {
            // Update
            const old = updatedPlans[existingIndex];
            updatedPlans[existingIndex] = {
              ...old,
              planTypeId: pt.id,
              outstandingAmount: row.outstanding,
              principal: row.principal,
              interest: row.interest,
              processingFee: row.processingFee,
              emiAmount: row.emiAmount,
              nextEmiDate: row.nextEmiDate,
              totalEmis: row.totalEmis,
              remainingEmis: row.remainingEmis,
              tenureMonths: row.tenureMonths,
              status: row.outstanding === 0 ? 'closed' : 'active',
              updatedAt: now,
            };
          } else {
            // Insert
            const newPlan: DuesPlan = {
              id: `plan_${Date.now()}_${idx}`,
              consumerId: consumer.id,
              planTypeId: pt.id,
              title: `${pt.name} - ${row.planReference}`,
              referenceNumber: row.planReference,
              status: row.outstanding === 0 ? 'closed' : 'active',
              outstandingAmount: row.outstanding,
              totalPaymentDue: row.outstanding,
              principal: row.principal,
              interest: row.interest,
              processingFee: row.processingFee,
              emiAmount: row.emiAmount,
              nextEmiDate: row.nextEmiDate,
              totalEmis: row.totalEmis,
              remainingEmis: row.remainingEmis,
              tenureMonths: row.tenureMonths,
              createdAt: now,
              updatedAt: now,
            };
            updatedPlans.push(newPlan);
          }

          successCount++;
        });

        if (successCount > 0) {
          get().logActivity({
            adminUser: adminName,
            action: 'BULK_CSV_DUES_UPDATE',
            consumerId: '-',
            consumerName: 'Multiple Consumers',
            oldValue: '-',
            newValue: `Processed ${successCount} plan records successfully.`,
          });
          set({ duesPlans: updatedPlans });
        }

        return { successCount, errors };
      },

      executePayment: (
        consumerId,
        planId,
        amount,
        mode,
        source = 'online',
        customRef
      ) => {
        const { duesPlans, payments, consumers } = get();
        const consumer = consumers.find((c) => c.id === consumerId);
        const consumerPlans = duesPlans.filter((p) => p.consumerId === consumerId && p.status === 'active');

        const now = new Date();
        const nowIso = now.toISOString();
        const dateTag = now.toISOString().slice(0, 10).replace(/-/g, '');
        const randomNum = Math.floor(1000 + Math.random() * 9000);
        const transactionRef = `TXN-AKR-${dateTag}-${randomNum}`;
        const receiptNumber = customRef || `REC-${dateTag}-${randomNum}`;

        const createdPayments: Payment[] = [];
        let updatedPlans = [...duesPlans];

        if (planId === 'all') {
          // Pay All - Allocate across active plans
          const allocations = allocatePayAllAmount(amount, consumerPlans);

          allocations.forEach((alloc, i) => {
            if (alloc.allocatedAmount <= 0) return;

            const targetPlan = updatedPlans.find((p) => p.id === alloc.planId);
            if (!targetPlan) return;

            const isEmi = alloc.allocatedAmount >= targetPlan.emiAmount;
            let updated = applyPaymentToPlan(targetPlan, alloc.allocatedAmount, isEmi);
            if (targetPlan.overdueAmount) {
              updated = {
                ...updated,
                overdueAmount: 0,
                missedMonths: 0,
                overdueRemarks: undefined,
              };
            }

            updatedPlans = updatedPlans.map((p) => (p.id === alloc.planId ? updated : p));

            const paymentRec: Payment = {
              id: `pay_${Date.now()}_${i}`,
              transactionRef,
              consumerId,
              planId: alloc.planId,
              planTypeId: targetPlan.planTypeId,
              amount: alloc.allocatedAmount,
              mode,
              status: 'success',
              reference: receiptNumber,
              source,
              createdAt: nowIso,
            };
            createdPayments.push(paymentRec);
          });
        } else {
          // Pay specific plan
          const targetPlan = updatedPlans.find((p) => p.id === planId);
          if (targetPlan) {
            const isEmi = amount >= targetPlan.emiAmount;
            let updated = applyPaymentToPlan(targetPlan, amount, isEmi);
            if (targetPlan.overdueAmount) {
              updated = {
                ...updated,
                overdueAmount: 0,
                missedMonths: 0,
                overdueRemarks: undefined,
              };
            }
            updatedPlans = updatedPlans.map((p) => (p.id === planId ? updated : p));

            const paymentRec: Payment = {
              id: `pay_${Date.now()}`,
              transactionRef,
              consumerId,
              planId,
              planTypeId: targetPlan.planTypeId,
              amount,
              mode,
              status: 'success',
              reference: receiptNumber,
              source,
              createdAt: nowIso,
            };
            createdPayments.push(paymentRec);
          }
        }

        // Add payment confirmation notification
        get().sendNotification({
          consumerId,
          title: 'Payment Successful',
          message: `Your payment of ₹${amount.toLocaleString('en-IN')} via ${mode} has been received. Reference: ${transactionRef}.`,
          type: 'payment_confirmation',
        });

        // If offline payment, log activity
        if (source === 'offline') {
          get().logActivity({
            adminUser: 'Staff Admin',
            action: 'RECORD_OFFLINE_PAYMENT',
            consumerId,
            consumerName: consumer?.name || 'Consumer',
            oldValue: `Payment Mode: ${mode}`,
            newValue: `Amount: ₹${amount}, Ref: ${receiptNumber}`,
          });
        }

        set({
          duesPlans: updatedPlans,
          payments: [...createdPayments, ...payments],
        });

        return {
          success: true,
          status: 'success',
          transactionRef,
          amount,
          mode,
          date: nowIso,
          receiptNumber,
          payments: createdPayments,
        };
      },

      addCardType: (cardData, adminName) => {
        const id = `card_${Date.now()}`;
        const newCard: CardType = { ...cardData, id };

        get().logActivity({
          adminUser: adminName,
          action: 'CREATE_CARD_TYPE',
          consumerId: '-',
          consumerName: 'System Master Data',
          oldValue: '-',
          newValue: `${newCard.name} (enabled: ${newCard.enabled})`,
        });

        set((state) => ({ cardTypes: [...state.cardTypes, newCard] }));
        return newCard;
      },

      updateCardType: (id, updates, adminName) => {
        const { cardTypes } = get();
        const oldCard = cardTypes.find((c) => c.id === id);
        if (!oldCard) return null;

        const updatedCard = { ...oldCard, ...updates };

        get().logActivity({
          adminUser: adminName,
          action: 'UPDATE_CARD_TYPE',
          consumerId: '-',
          consumerName: 'System Master Data',
          oldValue: `${oldCard.name} (enabled: ${oldCard.enabled})`,
          newValue: `${updatedCard.name} (enabled: ${updatedCard.enabled})`,
        });

        set((state) => ({
          cardTypes: state.cardTypes.map((c) => (c.id === id ? updatedCard : c)),
        }));
        return updatedCard;
      },

      deleteCardType: (id, adminName) => {
        const { cardTypes } = get();
        const card = cardTypes.find((c) => c.id === id);
        if (!card) return false;

        get().logActivity({
          adminUser: adminName,
          action: 'DELETE_CARD_TYPE',
          consumerId: '-',
          consumerName: 'System Master Data',
          oldValue: `${card.name}`,
          newValue: 'DELETED',
        });

        set((state) => ({
          cardTypes: state.cardTypes.filter((c) => c.id !== id),
        }));
        return true;
      },

      addCardRequest: (reqData) => {
        const id = `req_${Date.now()}`;
        const referenceNumber = `CR-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
        const now = new Date().toISOString();
        const newRequest: CardRequest = {
          ...reqData,
          id,
          referenceNumber,
          status: 'pending',
          createdAt: now,
          updatedAt: now,
        };

        set((state) => ({ cardRequests: [newRequest, ...state.cardRequests] }));

        // Notify admins / user
        get().sendNotification({
          consumerId: reqData.consumerId || null,
          title: 'Card Request Submitted',
          message: `Your application for ${reqData.cardTypeName} (Ref: ${referenceNumber}) has been submitted successfully for verification.`,
          type: 'general',
        });

        return newRequest;
      },

      setPlanOverdueFee: (planId, overdueAmount, missedWeeks, remarks, adminName) => {
        const { duesPlans, consumers } = get();
        const plan = duesPlans.find((p) => p.id === planId);
        if (!plan) return null;
        const consumer = consumers.find((c) => c.id === plan.consumerId);

        const overdueInfo = calculatePlanOverdue(plan);
        const effectiveWeeks = missedWeeks && missedWeeks > 0 ? missedWeeks : (overdueInfo.missedWeeks || 1);

        const updatedPlan: DuesPlan = {
          ...plan,
          overdueAmount,
          missedWeeks: effectiveWeeks,
          missedMonths: effectiveWeeks,
          overdueRemarks: remarks,
          overdueAssignedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        const updatedPlans = duesPlans.map((p) => (p.id === planId ? updatedPlan : p));

        get().logActivity({
          adminUser: adminName,
          action: 'LEVY_OVERDUE_FEE',
          consumerId: plan.consumerId,
          consumerName: consumer?.name || 'Consumer',
          oldValue: `Overdue: ₹${plan.overdueAmount || 0}`,
          newValue: `Late Fee: ₹${overdueAmount} (${effectiveWeeks} ${effectiveWeeks === 1 ? 'wk' : 'wks'}, total: ₹${(plan.emiAmount * effectiveWeeks) + overdueAmount})`,
        });

        get().sendNotification({
          consumerId: plan.consumerId,
          title: '⚠️ Overdue Notice & Late Fee Applied',
          message: `A late payment charge of ₹${overdueAmount.toLocaleString('en-IN')} has been applied to "${plan.title}". Total overdue payable is ₹${((plan.emiAmount * effectiveWeeks) + overdueAmount).toLocaleString('en-IN')}. Please clear immediately.`,
          type: 'emi_reminder',
        });

        set({ duesPlans: updatedPlans });
        return updatedPlan;
      },

      updateCardRequestStatus: (id, status, adminName, remarks, creditLimit) => {
        const { cardRequests } = get();
        const target = cardRequests.find((r) => r.id === id);
        if (!target) return null;
        const now = new Date().toISOString();
        const approvedLimit = creditLimit !== undefined ? creditLimit : (target.creditLimitApproved || 50000);
        const updated: CardRequest = {
          ...target,
          status,
          adminRemarks: remarks || target.adminRemarks,
          creditLimitApproved: status === 'approved' ? approvedLimit : target.creditLimitApproved,
          updatedAt: now,
        };

        // Sync Consumer: When approved, mark cardApproved: true and assign credit limit!
        const { consumers, consumerSession } = get();
        let updatedConsumers = [...consumers];
        let foundConsumer = updatedConsumers.find(
          (c) => (target.consumerId && c.id === target.consumerId) ||
                 c.mobile === target.phone ||
                 (target.email && c.email.toLowerCase() === target.email.toLowerCase())
        );

        let newSession = consumerSession;
        const cardNum = `51${Math.floor(10 + Math.random() * 90)} •••• •••• ${target.phone.slice(-4)}`;

        if (status === 'approved') {
          if (foundConsumer) {
            foundConsumer = {
              ...foundConsumer,
              cardApproved: true,
              cardStatus: 'approved',
              creditLimit: approvedLimit,
              cardNumber: foundConsumer.cardNumber || cardNum,
            };
            updatedConsumers = updatedConsumers.map((c) => (c.id === foundConsumer!.id ? foundConsumer! : c));
          } else {
            // Create approved consumer so they now appear in admin consumers page!
            const newAccSuffix = Math.floor(1000 + Math.random() * 9000);
            foundConsumer = {
              id: target.consumerId || `c_${Date.now()}`,
              name: target.fullName,
              mobile: target.phone,
              email: target.email || `user${newAccSuffix}@akr.com`,
              address: target.address,
              accountNumber: `AKR1000${newAccSuffix}`,
              status: 'active',
              passwordHash: 'Demo@123',
              cardApproved: true,
              creditLimit: approvedLimit,
              cardStatus: 'approved',
              cardNumber: cardNum,
              createdAt: target.createdAt || now,
            };
            updatedConsumers = [foundConsumer, ...updatedConsumers];
          }

          // CRITICAL: Always synchronize the isolated consumer session in localStorage
          try {
            const rawSession = localStorage.getItem('akr_consumer_session');
            if (rawSession) {
              const parsed = JSON.parse(rawSession);
              if (parsed?.consumer && (parsed.consumer.id === foundConsumer.id || parsed.consumer.mobile === target.phone)) {
                parsed.consumer = foundConsumer;
                localStorage.setItem('akr_consumer_session', JSON.stringify(parsed));
                newSession = parsed;
              }
            }
          } catch (e) {}

          if (consumerSession && (consumerSession.consumer.id === foundConsumer.id || consumerSession.consumer.mobile === target.phone)) {
            newSession = { ...consumerSession, consumer: foundConsumer };
          }
        }

        // When approved, resolve all requests for this phone / consumer to approved so no orphan pending remains
        const updatedRequests = cardRequests.map((r) => {
          if (r.id === id) return updated;
          if (
            status === 'approved' &&
            (r.phone === target.phone || (target.consumerId && r.consumerId === target.consumerId))
          ) {
            return {
              ...r,
              status: 'approved' as const,
              creditLimitApproved: approvedLimit,
              adminRemarks: remarks || r.adminRemarks || `Approved with application ${target.referenceNumber}`,
              updatedAt: now,
            };
          }
          return r;
        });

        set({
          cardRequests: updatedRequests,
          consumers: updatedConsumers,
          consumerSession: newSession,
        });

        get().logActivity({
          adminUser: adminName,
          action: status === 'approved' ? 'APPROVE_CARD_REQUEST' : 'REJECT_CARD_REQUEST',
          consumerId: target.consumerId || foundConsumer?.id || 'applicant',
          consumerName: target.fullName,
          oldValue: `Status: ${target.status}`,
          newValue: `Status: ${status} (Card: ${target.cardTypeName}, Limit: ₹${approvedLimit.toLocaleString('en-IN')})`,
        });

        if (target.consumerId || foundConsumer) {
          get().sendNotification({
            consumerId: target.consumerId || foundConsumer!.id,
            title: status === 'approved' ? 'Card Application Approved! 🎉' : 'Card Application Update',
            message:
              status === 'approved'
                ? `Congratulations! Your ${target.cardTypeName} application (${target.referenceNumber}) has been approved with a limit of ₹${approvedLimit.toLocaleString('en-IN')}.`
                : `Your ${target.cardTypeName} application (${target.referenceNumber}) could not be approved at this time. ${remarks || ''}`,
            type: 'general',
          });
        }

        return updated;
      },

      sendNotification: (notifData) => {
        const id = `notif_${Date.now()}`;
        const newNotif: AppNotification = {
          ...notifData,
          id,
          read: false,
          createdAt: new Date().toISOString(),
        };

        set((state) => ({ notifications: [newNotif, ...state.notifications] }));
        return newNotif;
      },

      markNotificationAsRead: (id) => {
        set((state) => ({
          notifications: state.notifications.map((n) =>
            n.id === id ? { ...n, read: true } : n
          ),
        }));
      },

      markAllNotificationsAsRead: (consumerId) => {
        set((state) => ({
          notifications: state.notifications.map((n) =>
            n.consumerId === consumerId || n.consumerId === null ? { ...n, read: true } : n
          ),
        }));
      },

      deleteNotification: (id) => {
        set((state) => ({
          notifications: state.notifications.filter((n) => n.id !== id),
        }));
      },

      clearAllNotifications: (consumerId) => {
        set((state) => ({
          notifications: consumerId
            ? state.notifications.filter((n) => n.consumerId !== consumerId && n.consumerId !== null)
            : [],
        }));
      },

      logActivity: (entry) => {
        const id = `log_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        const newLog: ActivityLog = {
          ...entry,
          id,
          createdAt: new Date().toISOString(),
        };
        set((state) => ({ activityLogs: [newLog, ...state.activityLogs] }));
      },
    }),
    {
      name: 'akr_credit_capital_data_store',
      version: 8,
      migrate: (persistedState: any, version: number) => {
        let state = persistedState || {};
        if (version < 4) {
          state = {
            ...state,
            consumers: INITIAL_CONSUMERS,
            duesPlans: INITIAL_DUES_PLANS,
            payments: INITIAL_PAYMENTS,
            cardTypes: INITIAL_CARD_TYPES,
            cardRequests: INITIAL_CARD_REQUESTS,
            notifications: INITIAL_NOTIFICATIONS,
            activityLogs: INITIAL_ACTIVITY_LOGS,
            consumerSession: { consumer: INITIAL_CONSUMERS[0], token: 'mock-consumer-token-123' },
          };
        }
        if (version < 5) {
          // If cardRequests is empty or missing, populate with INITIAL_CARD_REQUESTS
          const existing = Array.isArray(state.cardRequests) && state.cardRequests.length > 0
            ? state.cardRequests
            : INITIAL_CARD_REQUESTS;
          state = {
            ...state,
            cardRequests: existing,
          };
        }
        if (version < 6) {
          const rawRequests: CardRequest[] = Array.isArray(state.cardRequests) ? state.cardRequests : [];
          // Collect all approved card requests (e.g. Rahul Sharma CR-2026-4821 approved with ₹30,000)
          const approvedRequests = rawRequests.filter((r) => r.status === 'approved');
          const approvedPhones = new Set(approvedRequests.map((r) => r.phone));
          const approvedConsumerIds = new Set(approvedRequests.map((r) => r.consumerId).filter(Boolean) as string[]);
          const approvedLimitsByPhone = new Map<string, number>();
          approvedRequests.forEach((r) => {
            approvedLimitsByPhone.set(r.phone, r.creditLimitApproved || 30000);
            if (r.consumerId) approvedLimitsByPhone.set(r.consumerId, r.creditLimitApproved || 30000);
          });

          // Reconcile card requests: resolve duplicate pending requests for approved consumers
          const reconciledCardRequests = rawRequests.map((r) => {
            if (approvedPhones.has(r.phone) || (r.consumerId && approvedConsumerIds.has(r.consumerId))) {
              return {
                ...r,
                status: 'approved' as const,
                creditLimitApproved: approvedLimitsByPhone.get(r.phone) || approvedLimitsByPhone.get(r.consumerId || '') || 30000,
              };
            }
            return r;
          });

          // Reconcile consumers
          const reconciledConsumers = (state.consumers || INITIAL_CONSUMERS).map((c: Consumer) => {
            if (approvedPhones.has(c.mobile) || approvedConsumerIds.has(c.id)) {
              const limit = approvedLimitsByPhone.get(c.mobile) || approvedLimitsByPhone.get(c.id) || 30000;
              return {
                ...c,
                cardApproved: true,
                cardStatus: 'approved' as const,
                creditLimit: limit,
              };
            }
            return c;
          });

          // Reconcile consumer session
          let reconciledConsumerSession = state.consumerSession;
          if (reconciledConsumerSession?.consumer) {
            const sessMobile = reconciledConsumerSession.consumer.mobile;
            const sessId = reconciledConsumerSession.consumer.id;
            if (approvedPhones.has(sessMobile) || approvedConsumerIds.has(sessId)) {
              const limit = approvedLimitsByPhone.get(sessMobile) || approvedLimitsByPhone.get(sessId) || 30000;
              reconciledConsumerSession = {
                ...reconciledConsumerSession,
                consumer: {
                  ...reconciledConsumerSession.consumer,
                  cardApproved: true,
                  cardStatus: 'approved',
                  creditLimit: limit,
                },
              };
              try {
                localStorage.setItem('akr_consumer_session', JSON.stringify(reconciledConsumerSession));
              } catch (e) {}
            }
          }

          state = {
            ...state,
            cardRequests: reconciledCardRequests,
            consumers: reconciledConsumers,
            consumerSession: reconciledConsumerSession,
          };
        }
        if (version < 7) {
          // Ensure Rahul Sharma is approved with ₹30,000 credit limit by default
          const rawRequests: CardRequest[] = Array.isArray(state.cardRequests) && state.cardRequests.length > 0
            ? state.cardRequests
            : INITIAL_CARD_REQUESTS;

          const updatedRequests = rawRequests.map((r: CardRequest) => {
            if (r.phone === '9876543210' || r.consumerId === 'c_rahul_4821') {
              return {
                ...r,
                status: 'approved' as const,
                creditLimitApproved: 30000,
                adminRemarks: 'Card Approved with ₹30,000 credit limit',
              };
            }
            return r;
          });

          const consumersList = Array.isArray(state.consumers) && state.consumers.length > 0
            ? state.consumers
            : INITIAL_CONSUMERS;

          const updatedConsumers = consumersList.map((c: Consumer) => {
            if (c.mobile === '9876543210' || c.id === 'c_rahul_4821') {
              return {
                ...c,
                cardApproved: true,
                cardStatus: 'approved' as const,
                creditLimit: 30000,
                cardNumber: c.cardNumber || '5123 •••• •••• 4821',
              };
            }
            return c;
          });

          let updatedSession = state.consumerSession;
          if (updatedSession?.consumer) {
            if (updatedSession.consumer.mobile === '9876543210' || updatedSession.consumer.id === 'c_rahul_4821') {
              updatedSession = {
                ...updatedSession,
                consumer: {
                  ...updatedSession.consumer,
                  cardApproved: true,
                  cardStatus: 'approved',
                  creditLimit: 30000,
                  cardNumber: updatedSession.consumer.cardNumber || '5123 •••• •••• 4821',
                },
              };
              try {
                localStorage.setItem('akr_consumer_session', JSON.stringify(updatedSession));
              } catch (e) {}
            }
          }

          state = {
            ...state,
            cardRequests: updatedRequests,
            consumers: updatedConsumers,
            consumerSession: updatedSession,
          };
        }
        if (version < 8) {
          // Purge all mock/dummy records from persistent storage
          state = {
            ...state,
            consumers: (state.consumers || []).filter(
              (c: any) =>
                !['c_rahul_4821', 'c_sneha_1092', 'c_priya_5512', 'c_amit_9823'].includes(c.id) &&
                !c.email?.includes('@example.com')
            ),
            duesPlans: (state.duesPlans || []).filter(
              (p: any) => !['plan_priya_1', 'plan_amit_1'].includes(p.id)
            ),
            payments: (state.payments || []).filter(
              (p: any) => !['pay_priya_1', 'pay_mvme2fxj'].includes(p.id)
            ),
            cardRequests: (state.cardRequests || []).filter(
              (r: any) =>
                !['req_rahul_4821'].includes(r.id) && !r.email?.includes('@example.com')
            ),
            notifications: (state.notifications || []).filter(
              (n: any) => !['notif_welcome'].includes(n.id)
            ),
            activityLogs: (state.activityLogs || []).filter(
              (l: any) => !['log_init'].includes(l.id)
            ),
            consumerSession:
              state.consumerSession?.consumer?.email?.includes('@example.com')
                ? null
                : state.consumerSession,
          };
        }
        return state;
      },
      storage: createJSONStorage(() => ({
        getItem: (name: string) => {
          try {
            return typeof window !== 'undefined' ? window.localStorage.getItem(name) : null;
          } catch {
            return null;
          }
        },
        setItem: (name: string, value: string) => {
          if (typeof window === 'undefined') return;
          try {
            window.localStorage.setItem(name, value);
          } catch (err) {
            console.warn('[Store] localStorage quota exceeded, clearing stale store cache:', err);
            try {
              window.localStorage.removeItem(name);
            } catch {}
          }
        },
        removeItem: (name: string) => {
          try {
            if (typeof window !== 'undefined') window.localStorage.removeItem(name);
          } catch {}
        },
      })),
      onRehydrateStorage: () => (state) => {
        if (typeof window === 'undefined') return;
        // Restore isolated consumer session if store's consumerSession was cleared by an admin tab write
        let cSession = state?.consumerSession;
        if (!cSession) {
          try {
            const raw = localStorage.getItem('akr_consumer_session');
            if (raw) {
              const session = JSON.parse(raw);
              if (session?.userType === 'consumer') {
                cSession = session;
                useStore.setState({ consumerSession: session });
              }
            }
          } catch (e) {}
        }

        // Restore isolated admin session if store's adminSession was cleared by a consumer tab write
        if (!state?.adminSession) {
          try {
            const raw = localStorage.getItem('akr_admin_session');
            if (raw) {
              const session = JSON.parse(raw);
              if (session?.userType === 'admin') {
                useStore.setState({ adminSession: session });
              }
            }
          } catch (e) {}
        }

        // Reconcile approved card requests with consumers list & resolve duplicate pending requests
        if (state?.cardRequests && state?.consumers) {
          const approvedRequests = state.cardRequests.filter((r: CardRequest) => r.status === 'approved');
          const approvedPhones = new Set(approvedRequests.map((r: CardRequest) => r.phone));
          const approvedConsumerIds = new Set(approvedRequests.map((r: CardRequest) => r.consumerId).filter(Boolean) as string[]);

          let requestsNeedUpdate = false;
          const updatedCardRequests = state.cardRequests.map((r: CardRequest) => {
            if (r.status !== 'approved' && (approvedPhones.has(r.phone) || (r.consumerId && approvedConsumerIds.has(r.consumerId)))) {
              requestsNeedUpdate = true;
              const matchingApproved = approvedRequests.find((a) => a.phone === r.phone || (r.consumerId && a.consumerId === r.consumerId));
              return {
                ...r,
                status: 'approved' as const,
                creditLimitApproved: matchingApproved?.creditLimitApproved || 30000,
              };
            }
            return r;
          });

          if (requestsNeedUpdate) {
            useStore.setState({ cardRequests: updatedCardRequests });
          }

          let consumersNeedUpdate = false;
          const updatedConsumers = state.consumers.map((c: Consumer) => {
            const approvedReq = updatedCardRequests.find(
              (r: CardRequest) =>
                (r.consumerId === c.id || r.phone === c.mobile) && r.status === 'approved'
            );
            if (approvedReq && (!c.cardApproved || !c.creditLimit)) {
              consumersNeedUpdate = true;
              const resolvedLimit = c.creditLimit && c.creditLimit > 0 ? c.creditLimit : (approvedReq.creditLimitApproved || 50000);
              const updatedConsumer: Consumer = {
                ...c,
                cardApproved: true,
                cardStatus: 'approved' as const,
                creditLimit: resolvedLimit,
              };
              return updatedConsumer;
            }
            return c;
          });

          if (consumersNeedUpdate) {
            useStore.setState({ consumers: updatedConsumers });
          }

          // Sync consumerSession.consumer with latest consumer
          if (cSession?.consumer) {
            const live = updatedConsumers.find(
              (c: Consumer) => c.id === cSession!.consumer.id || c.mobile === cSession!.consumer.mobile
            );
            if (
              live &&
              (live.cardApproved !== cSession.consumer.cardApproved ||
                live.creditLimit !== cSession.consumer.creditLimit ||
                live.ltvLimitPercent !== cSession.consumer.ltvLimitPercent ||
                live.itvLimitPercent !== cSession.consumer.itvLimitPercent ||
                live.cardStatus !== cSession.consumer.cardStatus ||
                live.status !== cSession.consumer.status)
            ) {
              const updatedSession = { ...cSession, consumer: live };
              useStore.setState({ consumerSession: updatedSession });
              try {
                localStorage.setItem('akr_consumer_session', JSON.stringify(updatedSession));
              } catch {}
            }
          }
        }
      },
      partialize: (state) => {
        const isMocksEnabled = (import.meta as any).env?.VITE_ENABLE_MOCKS === 'true';
        if (!isMocksEnabled) {
          // In live AWS backend mode, keep collections in-memory only to avoid 5MB localStorage QuotaExceededError
          return {
            consumerSession: state.consumerSession,
            adminSession: state.adminSession,
            simulateNetworkError: state.simulateNetworkError,
          } as any;
        }
        return {
          consumers: state.consumers,
          adminUsers: state.adminUsers,
          planTypes: state.planTypes,
          duesPlans: state.duesPlans,
          payments: state.payments,
          cardTypes: state.cardTypes,
          cardRequests: state.cardRequests,
          notifications: state.notifications,
          activityLogs: state.activityLogs,
          consumerSession: state.consumerSession,
          adminSession: state.adminSession,
          simulateNetworkError: state.simulateNetworkError,
        };
      },
    }
  )
);

// Cross-tab synchronization via storage events
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === 'akr_credit_capital_data_store') {
      try {
        useStore.persist.rehydrate();
      } catch (e) {
        console.warn('Storage sync rehydration warning:', e);
      }
    }
    if (event.key === 'akr_consumer_session') {
      try {
        const raw = localStorage.getItem('akr_consumer_session');
        useStore.getState().setConsumerSession(raw ? JSON.parse(raw) : null);
      } catch (e) {}
    }
    if (event.key === 'akr_admin_session') {
      try {
        const raw = localStorage.getItem('akr_admin_session');
        useStore.getState().setAdminSession(raw ? JSON.parse(raw) : null);
      } catch (e) {}
    }
  });

  // When tab becomes active / focused, rehydrate store to ensure freshness across tabs
  window.addEventListener('focus', () => {
    try {
      useStore.persist.rehydrate();
    } catch (e) {}
  });
}
