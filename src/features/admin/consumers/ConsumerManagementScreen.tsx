import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Users,
  Search,
  Plus,
  Filter,
  Eye,
  EyeOff,
  Edit,
  Trash2,
  CheckCircle,
  XCircle,
  AlertCircle,
  Phone,
  Mail,
  CreditCard,
  History,
  FileSpreadsheet,
  Coins,
  PlusCircle,
  Calendar,
  Landmark,
  ShieldAlert,
  Check,
  Key,
  Copy,
  Lock,
  RefreshCw,
  X,
  ArrowUpCircle,
  AlertTriangle,
  TrendingUp,
  UserCheck,
  Ban,
  BookOpen,
} from 'lucide-react';
import { adminApi } from '../../../core/api';
import { useStore } from '../../../store';
import { broadcastLocalRealtimeEvent } from '../../../core/realtime/socket';
import { Consumer, DueStatus, DuesPlan, Payment, PlanType, PlanCategory } from '../../../core/types';
import { formatCurrency, formatDisplayDate, maskAccount, formatDateOnlyIST } from '../../../core/formatters';
import { calculateLtvSummary } from '../../../core/domain';
import { MarkPaymentModal } from '../../../components/admin/MarkPaymentModal';
import { ConsumerLedgerModal } from '../../../components/admin/ConsumerLedgerModal';
import {
  adminConsumerFormSchema,
  AdminConsumerFormData,
  adminDuesPlanFormSchema,
  AdminDuesPlanFormData,
} from '../../../core/validation';
import {
  StatusBadge,
  Modal,
  InputField,
  GoldButton,
  OutlineGoldButton,
  Skeleton,
} from '../../../components/ui';
import { EmiTenureCalculator, EmiCalculationResult } from '../../../components/admin/EmiTenureCalculator';

export const ConsumerManagementScreen: React.FC = () => {
  const navigate = useNavigate();
  const [consumers, setConsumers] = useState<any[]>([]);
  const [planTypes, setPlanTypes] = useState<PlanType[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [datePreset, setDatePreset] = useState<string>('all'); // 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'custom'
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  // Modals & Drawers
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingConsumer, setEditingConsumer] = useState<any | null>(null);
  const [viewingConsumer, setViewingConsumer] = useState<any | null>(null);
  const [ledgerConsumer, setLedgerConsumer] = useState<Consumer | null>(null);
  const [consumerDues, setConsumerDues] = useState<DuesPlan[]>([]);
  const [consumerPayments, setConsumerPayments] = useState<Payment[]>([]);

  // Add/Edit Dues/EMI Modal State
  const [isAddDuesModalOpen, setIsAddDuesModalOpen] = useState(false);
  const [targetConsumerForDues, setTargetConsumerForDues] = useState<any | null>(null);
  const [editingDuesPlan, setEditingDuesPlan] = useState<DuesPlan | null>(null);
  const [duesFormError, setDuesFormError] = useState<string | null>(null);

  // Credit Limit Upgrade States inside Add/Edit Dues Modal
  const [isUpgradingLimit, setIsUpgradingLimit] = useState(false);
  const [newCreditLimitInput, setNewCreditLimitInput] = useState<string>('');
  const [isSavingLimitUpgrade, setIsSavingLimitUpgrade] = useState(false);
  const [upgradeSuccessMsg, setUpgradeSuccessMsg] = useState<string | null>(null);
  const [showCustomUpgradeInput, setShowCustomUpgradeInput] = useState(false);

  // Standalone Quick Credit Limit Modal for direct table upgrades
  const [quickLimitConsumer, setQuickLimitConsumer] = useState<any | null>(null);
  const [quickLimitInput, setQuickLimitInput] = useState<string>('');
  const [isSavingQuickLimit, setIsSavingQuickLimit] = useState(false);

  // Plan Delete Confirmation Modal State
  const [planToDelete, setPlanToDelete] = useState<{ plan: DuesPlan; consumer: any } | null>(null);
  const [isDeletingPlan, setIsDeletingPlan] = useState(false);

  // Delete Confirmation Modal State
  const [consumerToDelete, setConsumerToDelete] = useState<any | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Separate Mark Payment Done Modal State
  const [markPaidTarget, setMarkPaidTarget] = useState<{ consumerId: string; planId: string } | null>(null);

  // Feedback Toast
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Credential Visibility & Copy States
  const [showPasswordMap, setShowPasswordMap] = useState<Record<string, boolean>>({});
  const [showModalPassword, setShowModalPassword] = useState(false);
  const [showDrawerPassword, setShowDrawerPassword] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 2200);
  };

  const adminSession = useStore((state) => state.adminSession);
  const isSuperAdmin = adminSession?.role === 'super_admin';

  const [formError, setFormError] = useState<string | null>(null);

  // Consumer registration form
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<AdminConsumerFormData>({
    resolver: zodResolver(adminConsumerFormSchema),
    defaultValues: {
      status: 'active',
      password: 'Demo@123',
    },
  });

  const generatePassword = () => {
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const newPass = `Akr@${randomSuffix}`;
    setValue('password', newPass, { shouldValidate: true });
    setShowModalPassword(true);
  };

  // Dues / EMI Plan form
  const duesForm = useForm<AdminDuesPlanFormData>({
    resolver: zodResolver(adminDuesPlanFormSchema),
    defaultValues: {
      planTypeId: '',
      title: 'Personal Loan EMI',
      referenceNumber: `LN-${Date.now().toString().slice(-4)}`,
      principal: 15000,
      interest: 2000,
      processingFee: 500,
      emiAmount: 2500,
      nextEmiDate: '2026-11-25',
      totalEmis: 12,
      remainingEmis: 12,
      tenureMonths: 12,
    },
  });

  const duesPrincipal = duesForm.watch('principal') || 0;
  const duesInterest = duesForm.watch('interest') || 0;
  const duesFee = duesForm.watch('processingFee') || 0;
  const calculatedTotalOutstanding = Number(duesPrincipal) + Number(duesInterest) + Number(duesFee);

  // Custom Plan Type creation inside Add Plan Form
  const [isCreatingPlanType, setIsCreatingPlanType] = useState(false);
  const [newPlanTypeName, setNewPlanTypeName] = useState('');
  const [newPlanTypeCategory, setNewPlanTypeCategory] = useState<PlanCategory>('SAREE_EMI');
  const [isSavingPlanType, setIsSavingPlanType] = useState(false);

  const handleSaveCustomPlanType = async () => {
    if (!newPlanTypeName.trim()) return;
    try {
      setIsSavingPlanType(true);
      const created = await adminApi.createPlanType({
        name: newPlanTypeName.trim(),
        category: newPlanTypeCategory,
        icon: 'shopping-bag',
        enabled: true,
      });

      // Update local state list
      setPlanTypes((prev) => {
        const filtered = prev.filter((p) => p.id !== created.id);
        return [...filtered, created];
      });

      // Update Zustand store so other admin screens also see it immediately
      useStore.setState((state) => ({
        planTypes: [...state.planTypes.filter((p) => p.id !== created.id), created],
      }));

      // Immediately select in the form
      duesForm.setValue('planTypeId', created.id);
      if (!duesForm.getValues('title') || duesForm.getValues('title') === 'Personal Loan EMI') {
        duesForm.setValue('title', `${created.name} EMI`);
      }

      setIsCreatingPlanType(false);
      setNewPlanTypeName('');
      setSuccessToast(`Custom EMI Type "${created.name}" created and selected!`);
      setTimeout(() => setSuccessToast(null), 4000);
    } catch (err: any) {
      alert(err.message || 'Failed to create custom EMI plan type');
    } finally {
      setIsSavingPlanType(false);
    }
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const [cData, ptData] = await Promise.all([
        adminApi.getConsumers(),
        adminApi.getPlanTypes(),
      ]);
      setConsumers(cData);
      setPlanTypes(ptData);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();

    const handleRealtimeConsumer = (e: any) => {
      const detail = e.detail;
      if (detail?.consumerId) {
        setConsumers((prev) =>
          prev.map((c) =>
            c.id === detail.consumerId
              ? {
                  ...c,
                  creditLimit: detail.creditLimit !== undefined ? Number(detail.creditLimit) : c.creditLimit,
                  ltvLimitPercent:
                    (detail.ltvLimitPercent ?? detail.itvLimitPercent) !== undefined
                      ? Number(detail.ltvLimitPercent ?? detail.itvLimitPercent)
                      : c.ltvLimitPercent,
                  itvLimitPercent:
                    (detail.ltvLimitPercent ?? detail.itvLimitPercent) !== undefined
                      ? Number(detail.ltvLimitPercent ?? detail.itvLimitPercent)
                      : c.itvLimitPercent,
                  cardApproved: detail.cardApproved !== undefined ? detail.cardApproved : c.cardApproved,
                  cardStatus: detail.cardStatus || c.cardStatus,
                  status: detail.status || c.status,
                }
              : c
          )
        );
      }
    };

    const handleRealtimeDues = () => {
      loadData();
    };

    window.addEventListener('akr_consumer_realtime_update', handleRealtimeConsumer);
    window.addEventListener('akr_dues_realtime_update', handleRealtimeDues);

    return () => {
      window.removeEventListener('akr_consumer_realtime_update', handleRealtimeConsumer);
      window.removeEventListener('akr_dues_realtime_update', handleRealtimeDues);
    };
  }, []);

  const handleCreateOrUpdate = async (data: AdminConsumerFormData) => {
    try {
      setFormError(null);
      if (editingConsumer) {
        const creditLimitVal = data.creditLimit !== undefined && data.creditLimit !== null ? Number(data.creditLimit) : (editingConsumer.creditLimit || 50000);
        await adminApi.updateConsumer(editingConsumer.id, {
          name: data.name,
          mobile: data.mobile,
          email: data.email,
          address: data.address,
          accountNumber: data.accountNumber,
          status: data.status,
          passwordHash: data.password || editingConsumer.passwordHash || 'Demo@123',
          creditLimit: creditLimitVal,
        });

        // Broadcast to Zustand store & session
        useStore.getState().updateConsumerProfile(editingConsumer.id, { creditLimit: creditLimitVal });
        useStore.setState((state) => ({
          consumers: state.consumers.map((c) =>
            c.id === editingConsumer.id ? { ...c, creditLimit: creditLimitVal } : c
          ),
          cardRequests: state.cardRequests.map((r) =>
            r.consumerId === editingConsumer.id || r.phone === editingConsumer.mobile
              ? { ...r, creditLimitApproved: creditLimitVal }
              : r
          ),
        }));

        setSuccessToast(`Consumer ${data.name} updated successfully! (ID: ${data.accountNumber}, Limit: ₹${creditLimitVal.toLocaleString('en-IN')})`);
      } else {
        const passwordToUse = data.password?.trim() || 'Demo@123';
        const creditLimitVal = data.creditLimit !== undefined && data.creditLimit !== null ? Number(data.creditLimit) : 50000;
        const created = await adminApi.createConsumer({
          name: data.name,
          mobile: data.mobile,
          email: data.email,
          address: data.address,
          accountNumber: data.accountNumber,
          status: data.status,
          passwordHash: passwordToUse,
          creditLimit: creditLimitVal,
          cardApproved: true,
          cardStatus: 'approved',
        });
        useStore.getState().addConsumer(created);
        setSuccessToast(`Consumer ${data.name} registered! ID: ${data.accountNumber}, Limit: ₹${creditLimitVal.toLocaleString('en-IN')}`);
      }
      setIsAddModalOpen(false);
      setEditingConsumer(null);
      reset();
      await loadData();
      setTimeout(() => setSuccessToast(null), 4000);
    } catch (err: any) {
      setFormError(err.message || 'Error saving consumer');
    }
  };

  const openEdit = (c: any) => {
    setEditingConsumer(c);
    setValue('name', c.name);
    setValue('mobile', c.mobile);
    setValue('email', c.email);
    setValue('address', c.address || '');
    setValue('accountNumber', c.accountNumber);
    setValue('status', c.status);
    setValue('password', c.passwordHash || 'Demo@123');
    setValue('creditLimit', c.creditLimit || 50000);
    setShowModalPassword(false);
    setIsAddModalOpen(true);
  };

  // Open the Add EMI / Dues Plan Modal for a specific consumer
  const openAddDues = (c: any) => {
    if (c.cardStatus === 'suspended') {
      alert(
        `Privilege Card for ${c.name} is currently SUSPENDED!\n\nNew EMI plans cannot be assigned while this customer's card is suspended. Please go to "Suspended Users" to review details and reactivate the card first.`
      );
      return;
    }
    setTargetConsumerForDues(c);
    setEditingDuesPlan(null);
    setDuesFormError(null);
    setIsUpgradingLimit(false);
    setShowCustomUpgradeInput(false);
    setUpgradeSuccessMsg(null);
    setNewCreditLimitInput(String(c.creditLimit || 50000));
    const defaultPt = planTypes.find((p) => p.enabled)?.id || 'pt_loan_emi';
    duesForm.reset({
      planTypeId: defaultPt,
      title: 'Personal Loan EMI',
      referenceNumber: `LN-${c.accountNumber?.slice(-4) || '101'}-${Date.now().toString().slice(-4)}`,
      principal: 15000,
      interest: 0,
      processingFee: 0,
      emiAmount: 1250,
      nextEmiDate: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().split('T')[0],
      totalEmis: 12,
      remainingEmis: 12,
      tenureWeeks: 12,
      tenureMonths: 3,
    });
    setIsAddDuesModalOpen(true);
  };

  const openEditDues = (plan: DuesPlan, c: any) => {
    setTargetConsumerForDues(c);
    setEditingDuesPlan(plan);
    setDuesFormError(null);
    setIsUpgradingLimit(false);
    setShowCustomUpgradeInput(false);
    setUpgradeSuccessMsg(null);
    setNewCreditLimitInput(String(c.creditLimit || 50000));
    const weeks = plan.tenureWeeks || (plan.tenureMonths ? plan.tenureMonths * 4 : plan.totalEmis || 12);
    duesForm.reset({
      planTypeId: plan.planTypeId,
      title: plan.title,
      referenceNumber: plan.referenceNumber,
      principal: plan.principal,
      interest: plan.interest || 0,
      processingFee: plan.processingFee || 0,
      emiAmount: plan.emiAmount,
      nextEmiDate: plan.nextEmiDate ? plan.nextEmiDate.split('T')[0] : new Date().toISOString().split('T')[0],
      totalEmis: plan.totalEmis,
      remainingEmis: plan.remainingEmis,
      tenureWeeks: weeks,
      tenureMonths: plan.tenureMonths || Math.ceil(weeks / 4),
    });
    setIsAddDuesModalOpen(true);
  };

  const handleUpgradeCreditLimit = async (suggestedAmount?: number) => {
    if (!targetConsumerForDues) return;
    const targetLimit = suggestedAmount !== undefined ? suggestedAmount : Number(newCreditLimitInput);
    if (!targetLimit || isNaN(targetLimit) || targetLimit <= 0) {
      alert('Please enter a valid credit limit greater than ₹0');
      return;
    }
    try {
      setIsSavingLimitUpgrade(true);
      await adminApi.updateConsumer(targetConsumerForDues.id, { creditLimit: targetLimit });

      // Update local state
      setTargetConsumerForDues((prev: any) => ({ ...prev, creditLimit: targetLimit }));
      setConsumers((prev) =>
        prev.map((c) => (c.id === targetConsumerForDues.id ? { ...c, creditLimit: targetLimit } : c))
      );

      // Synchronize Zustand store immediately across all admin pages
      useStore.getState().updateConsumerProfile(targetConsumerForDues.id, { creditLimit: targetLimit });
      useStore.setState((state) => ({
        consumers: state.consumers.map((c) =>
          c.id === targetConsumerForDues.id ? { ...c, creditLimit: targetLimit } : c
        ),
        cardRequests: state.cardRequests.map((r) =>
          r.consumerId === targetConsumerForDues.id || r.phone === targetConsumerForDues.mobile
            ? { ...r, creditLimitApproved: targetLimit }
            : r
        ),
      }));

      // Synchronize consumer session if active
      const cSession = useStore.getState().consumerSession;
      if (cSession && (cSession.consumer.id === targetConsumerForDues.id || cSession.consumer.mobile === targetConsumerForDues.mobile)) {
        const updatedSession = {
          ...cSession,
          consumer: { ...cSession.consumer, creditLimit: targetLimit },
        };
        useStore.setState({ consumerSession: updatedSession });
        try {
          localStorage.setItem('akr_consumer_session', JSON.stringify(updatedSession));
        } catch (e) {}
      }

      window.dispatchEvent(new CustomEvent('akr_limit_updated', { detail: { consumerId: targetConsumerForDues.id, creditLimit: targetLimit } }));
      broadcastLocalRealtimeEvent('CONSUMER_UPDATED', {
        consumerId: targetConsumerForDues.id,
        mobile: targetConsumerForDues.mobile,
        creditLimit: targetLimit,
      });

      setUpgradeSuccessMsg(`Credit limit successfully upgraded to ₹${targetLimit.toLocaleString('en-IN')}!`);
      setIsUpgradingLimit(false);
      setDuesFormError(null);
      setTimeout(() => setUpgradeSuccessMsg(null), 4000);
    } catch (err: any) {
      alert(err.message || 'Failed to upgrade credit limit');
    } finally {
      setIsSavingLimitUpgrade(false);
    }
  };

  const openQuickLimitModal = (consumer: any) => {
    setQuickLimitConsumer(consumer);
    setQuickLimitInput(String(consumer.creditLimit || 50000));
  };

  const handleSaveQuickLimit = async () => {
    if (!quickLimitConsumer) return;
    const targetLimit = Number(quickLimitInput);
    if (!targetLimit || isNaN(targetLimit) || targetLimit <= 0) {
      alert('Please enter a valid credit limit greater than ₹0');
      return;
    }
    try {
      setIsSavingQuickLimit(true);
      await adminApi.updateConsumer(quickLimitConsumer.id, { creditLimit: targetLimit });

      setConsumers((prev) =>
        prev.map((c) => (c.id === quickLimitConsumer.id ? { ...c, creditLimit: targetLimit } : c))
      );

      useStore.getState().updateConsumerProfile(quickLimitConsumer.id, { creditLimit: targetLimit });
      useStore.setState((state) => ({
        consumers: state.consumers.map((c) =>
          c.id === quickLimitConsumer.id ? { ...c, creditLimit: targetLimit } : c
        ),
        cardRequests: state.cardRequests.map((r) =>
          r.consumerId === quickLimitConsumer.id || r.phone === quickLimitConsumer.mobile
            ? { ...r, creditLimitApproved: targetLimit }
            : r
        ),
      }));

      const cSession = useStore.getState().consumerSession;
      if (cSession && (cSession.consumer.id === quickLimitConsumer.id || cSession.consumer.mobile === quickLimitConsumer.mobile)) {
        const updatedSession = {
          ...cSession,
          consumer: { ...cSession.consumer, creditLimit: targetLimit },
        };
        useStore.setState({ consumerSession: updatedSession });
        try {
          localStorage.setItem('akr_consumer_session', JSON.stringify(updatedSession));
        } catch (e) {}
      }

      window.dispatchEvent(new CustomEvent('akr_limit_updated', { detail: { consumerId: quickLimitConsumer.id, creditLimit: targetLimit } }));
      broadcastLocalRealtimeEvent('CONSUMER_UPDATED', {
        consumerId: quickLimitConsumer.id,
        mobile: quickLimitConsumer.mobile,
        creditLimit: targetLimit,
      });

      setSuccessToast(`Credit limit for ${quickLimitConsumer.name} upgraded to ₹${targetLimit.toLocaleString('en-IN')}!`);
      setQuickLimitConsumer(null);
      setTimeout(() => setSuccessToast(null), 4000);
    } catch (err: any) {
      alert(err.message || 'Failed to update credit limit');
    } finally {
      setIsSavingQuickLimit(false);
    }
  };

  const handleApplyEmiCalculation = (calc: EmiCalculationResult) => {
    duesForm.setValue('interest', calc.interestAmount);
    duesForm.setValue('emiAmount', calc.emiAmount);
    duesForm.setValue('tenureWeeks', calc.tenureWeeks);
    duesForm.setValue('tenureMonths', calc.tenureMonths);
    duesForm.setValue('totalEmis', calc.totalEmis);
    duesForm.setValue('remainingEmis', calc.remainingEmis);
  };

  const handleQuickDueDate = (type: '7d' | '14d' | '21d' | '30d') => {
    const now = new Date();
    const target = new Date();
    if (type === '7d') {
      target.setDate(now.getDate() + 7);
    } else if (type === '14d') {
      target.setDate(now.getDate() + 14);
    } else if (type === '21d') {
      target.setDate(now.getDate() + 21);
    } else if (type === '30d') {
      target.setDate(now.getDate() + 30);
    }
    duesForm.setValue('nextEmiDate', target.toISOString().split('T')[0]);
  };

  const handleDuesFormValidationError = (errors: any) => {
    console.error('Dues form validation errors:', errors);
    const firstErrorMessage = Object.values(errors)[0] as any;
    setDuesFormError(
      firstErrorMessage?.message || 'Please check the required fields in the form.'
    );
  };

  const handleCreateDuesPlan = async (data: AdminDuesPlanFormData) => {
    if (!targetConsumerForDues) return;
    try {
      setDuesFormError(null);
      const principal = Number(data.principal) || 0;

      // Card suspension / blocked check
      if (
        !editingDuesPlan &&
        (targetConsumerForDues.cardStatus === 'suspended' ||
          targetConsumerForDues.status === 'blocked' ||
          targetConsumerForDues.status === 'inactive')
      ) {
        setDuesFormError(
          `Customer Privilege Card is currently ${targetConsumerForDues.status === 'blocked' ? 'BLOCKED' : 'SUSPENDED'}! New EMI plans cannot be assigned to ${targetConsumerForDues.name} until reactivated.`
        );
        return;
      }

      // Real-time LTV credit limit enforcement
      const consumerLimit = Number(targetConsumerForDues.creditLimit) || 0;
      const currentOutstanding = Number(targetConsumerForDues.totalOutstanding) || 0;
      const adjustedOutstanding = editingDuesPlan
        ? Math.max(0, currentOutstanding - (Number(editingDuesPlan.outstandingAmount) || 0))
        : currentOutstanding;
      const ltv = calculateLtvSummary(
        consumerLimit,
        targetConsumerForDues.ltvLimitPercent ?? targetConsumerForDues.itvLimitPercent,
        adjustedOutstanding
      );
      const availableBalance = ltv.availableCredit;

      if (principal > availableBalance) {
        setDuesFormError(
          `LTV Purchase Limit exceeded (${ltv.ltvPercent}% of ₹${consumerLimit.toLocaleString('en-IN')} = ₹${ltv.usableLimit.toLocaleString('en-IN')})! Customer's available balance is ${formatCurrency(availableBalance)}, but requested principal is ${formatCurrency(principal)}.`
        );
        return;
      }

      const interest = Number(data.interest) || 0;
      const processingFee = Number(data.processingFee) || 0;
      const calculatedTotal = principal + interest + processingFee;
      const tenureWeeks = Number(data.tenureWeeks) || Number(data.totalEmis) || (Number(data.tenureMonths) ? Number(data.tenureMonths) * 4 : 12);
      const tenureMonths = Number(data.tenureMonths) || Math.ceil(tenureWeeks / 4);

      const planPayload = {
        ...data,
        principal,
        interest,
        processingFee,
        outstandingAmount: calculatedTotal,
        totalPaymentDue: calculatedTotal,
        tenureWeeks,
        tenureMonths,
        nextEmiDate: data.nextEmiDate ? data.nextEmiDate.split('T')[0] : new Date().toISOString().split('T')[0],
        consumerId: targetConsumerForDues.id,
        status: 'active' as const,
      };

      if (editingDuesPlan) {
        await adminApi.updateDuesPlan(editingDuesPlan.id, planPayload);
        setSuccessToast(`EMI Plan "${data.title}" updated successfully!`);
      } else {
        await adminApi.createDuesPlan(planPayload);
        setSuccessToast(`EMI Plan "${data.title}" created & assigned to ${targetConsumerForDues.name}!`);
      }

      // Reload consumers to update total outstanding and plan counts
      await loadData();

      // If viewingConsumer drawer is currently open, refresh their dues list
      if (viewingConsumer && viewingConsumer.id === targetConsumerForDues.id) {
        const updatedDues = await adminApi.getConsumerDues(targetConsumerForDues.id);
        setConsumerDues(updatedDues);
      }

      setIsAddDuesModalOpen(false);
      setEditingDuesPlan(null);
      setTimeout(() => setSuccessToast(null), 4000);
    } catch (err: any) {
      console.error('Error saving dues plan:', err);
      setDuesFormError(err.message || 'Error saving EMI plan');
    }
  };

  const confirmDeletePlan = async () => {
    if (!planToDelete) return;
    try {
      setIsDeletingPlan(true);
      await adminApi.deleteDuesPlan(planToDelete.plan.id);
      await loadData();
      if (viewingConsumer) {
        const updatedDues = await adminApi.getConsumerDues(viewingConsumer.id);
        setConsumerDues(updatedDues);
      }
      setSuccessToast(`Plan "${planToDelete.plan.title}" deleted successfully!`);
      setPlanToDelete(null);
      setTimeout(() => setSuccessToast(null), 4000);
    } catch (err: any) {
      alert(err.message || 'Error deleting plan');
    } finally {
      setIsDeletingPlan(false);
    }
  };

  const confirmDelete = async () => {
    if (!consumerToDelete) return;
    try {
      setIsDeleting(true);
      await adminApi.deleteConsumer(consumerToDelete.id);
      setConsumers((prev) => prev.filter((c) => c.id !== consumerToDelete.id));
      if (viewingConsumer?.id === consumerToDelete.id) {
        setViewingConsumer(null);
      }
      setSuccessToast(`Consumer ${consumerToDelete.name} was permanently deleted.`);
      setTimeout(() => setSuccessToast(null), 4000);
      setConsumerToDelete(null);
    } catch (err: any) {
      // Fallback to direct store deletion to guarantee responsiveness
      useStore.getState().deleteConsumerByAdmin(
        consumerToDelete.id,
        adminSession?.admin.name || 'Admin'
      );
      setConsumers((prev) => prev.filter((c) => c.id !== consumerToDelete.id));
      if (viewingConsumer?.id === consumerToDelete.id) {
        setViewingConsumer(null);
      }
      setSuccessToast(`Consumer ${consumerToDelete.name} was permanently deleted.`);
      setTimeout(() => setSuccessToast(null), 4000);
      setConsumerToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const openView = async (c: any) => {
    setViewingConsumer(c);
    setShowDrawerPassword(false);
    try {
      const [dues, allPayments] = await Promise.all([
        adminApi.getConsumerDues(c.id).catch(() => []),
        adminApi.getPayments().catch(() => []),
      ]);
      setConsumerDues(dues || []);
      const pays = (allPayments || []).filter((p: any) => p.consumerId === c.id);
      setConsumerPayments(pays);
    } catch (err) {
      console.error(err);
      setConsumerDues([]);
      setConsumerPayments([]);
    }
  };

  const todayIST = useMemo(() => formatDateOnlyIST(new Date().toISOString()), []);

  const filtered = consumers.filter((c) => {
    // 1. Strict Gating: ONLY show consumers whose EMI Card application has been approved!
    if (c.cardApproved !== true) return false;

    // 2. Status Filter
    if (statusFilter !== 'all') {
      if (statusFilter === 'inactive' && c.status !== 'inactive') return false;
      if (statusFilter !== 'inactive' && c.dueStatus.toLowerCase() !== statusFilter.toLowerCase()) return false;
    }

    // 3. Date-wise Filter
    if (datePreset !== 'all') {
      const consumerDateIST = formatDateOnlyIST(c.createdAt);
      if (datePreset === 'today') {
        if (consumerDateIST !== todayIST) return false;
      } else if (datePreset === 'yesterday') {
        const yesterday = new Date(Date.now() - 24 * 3600 * 1000);
        const yesterdayIST = formatDateOnlyIST(yesterday.toISOString());
        if (consumerDateIST !== yesterdayIST) return false;
      } else if (datePreset === 'week') {
        const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
        if (new Date(c.createdAt) < weekAgo) return false;
      } else if (datePreset === 'month') {
        const currentMonthIST = todayIST.slice(0, 7);
        if (consumerDateIST.slice(0, 7) !== currentMonthIST) return false;
      } else if (datePreset === 'custom') {
        if (fromDate && consumerDateIST < fromDate) return false;
        if (toDate && consumerDateIST > toDate) return false;
      }
    }

    // 4. Search Query Filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        (c.name || '').toLowerCase().includes(q) ||
        (c.mobile || '').includes(q) ||
        (c.accountNumber || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="p-4 sm:p-6 md:p-8 space-y-6">
      {/* Toast Feedback */}
      {successToast && (
        <div className="fixed top-5 right-5 z-50 p-3.5 rounded-xl bg-emerald-950/90 border border-emerald-600/80 text-emerald-200 text-xs font-semibold shadow-2xl flex items-center gap-2 animate-bounce">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{successToast}</span>
        </div>
      )}

      {/* Top Header & Add Consumer Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-serif font-bold text-white tracking-wide">
              Consumer Portfolio Directory
            </h1>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              Card Approved Only
            </span>
            <button
              type="button"
              onClick={() => navigate('/admin/users')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#18181D] hover:bg-[#22222A] text-zinc-300 hover:text-akr-gold border border-zinc-800 hover:border-akr-gold/40 transition-all cursor-pointer shadow-sm"
              title="View all registered users and onboarding status"
            >
              <UserCheck className="w-3.5 h-3.5 text-akr-gold" />
              <span>Registered Users</span>
            </button>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Displaying consumers with approved EMI Cards. Manage credentials, view active EMIs, and track credit limits.
          </p>
        </div>

        <button
          onClick={() => {
            setEditingConsumer(null);
            reset({
              name: '',
              mobile: '',
              email: '',
              address: '',
              accountNumber: `AKR${Math.floor(100000 + Math.random() * 900000)}`,
              status: 'active',
              password: 'Demo@123',
            });
            setShowModalPassword(false);
            setIsAddModalOpen(true);
          }}
          className="self-start sm:self-auto whitespace-nowrap flex items-center gap-2 px-4 py-2.5 rounded-xl bg-akr-gold text-black font-bold text-xs hover:bg-akr-gold-light transition-all shadow-md active:scale-95"
        >
          <Plus className="w-4 h-4" />
          <span>Add New Consumer</span>
        </button>
      </div>

      {/* Search, Status & Date Filter Controls */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          {/* Search Input */}
          <div className="flex-1 relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by consumer name, mobile number, or account number..."
              className="w-full bg-[#141417] border border-zinc-800 text-white rounded-xl pl-10 pr-4 py-2.5 text-xs outline-none focus:border-akr-gold"
            />
          </div>

          {/* Status Filter */}
          <div className="sm:w-52 relative">
            <Filter className="w-3.5 h-3.5 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full bg-[#141417] border border-zinc-800 text-white rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-akr-gold appearance-none cursor-pointer"
            >
              <option value="all">All Statuses ({consumers.filter(c => c.cardApproved === true).length})</option>
              <option value="clear">Clear</option>
              <option value="due soon">Due Soon</option>
              <option value="overdue">Overdue</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          {/* Date Filter Preset */}
          <div className="sm:w-48 relative">
            <Calendar className="w-3.5 h-3.5 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value)}
              className="w-full bg-[#141417] border border-zinc-800 text-white rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-akr-gold appearance-none cursor-pointer"
            >
              <option value="all">All Time (Joined)</option>
              <option value="today">Joined Today</option>
              <option value="yesterday">Joined Yesterday</option>
              <option value="week">Past 7 Days</option>
              <option value="month">This Month</option>
              <option value="custom">Custom Date Range</option>
            </select>
          </div>
        </div>

        {/* Custom Date Range Pickers (shown when custom is selected or can be toggled) */}
        {datePreset === 'custom' && (
          <div className="p-3 rounded-xl bg-[#141417] border border-akr-border/80 flex flex-wrap items-center gap-3 text-xs">
            <span className="text-zinc-400 font-medium flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-akr-gold" />
              <span>Joined Date Range:</span>
            </span>
            <div className="flex items-center gap-2">
              <span className="text-zinc-500">From:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="bg-[#1c1c22] border border-zinc-700 text-white rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-akr-gold"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-zinc-500">To:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="bg-[#1c1c22] border border-zinc-700 text-white rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-akr-gold"
              />
            </div>
            {(fromDate || toDate) && (
              <button
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                  setDatePreset('all');
                }}
                className="text-akr-gold hover:underline text-[11px] font-bold ml-auto"
              >
                Clear Dates
              </button>
            )}
          </div>
        )}

        {/* Filter Indicator Bar */}
        <div className="flex items-center justify-between text-xs text-zinc-400 px-1">
          <span>
            Showing <strong className="text-white">{filtered.length}</strong> approved consumer accounts
            {datePreset !== 'all' && (
              <span className="text-akr-gold ml-1">
                (Filtered by {datePreset === 'custom' ? `${fromDate || 'start'} to ${toDate || 'today'}` : datePreset})
              </span>
            )}
          </span>
          {(searchQuery || statusFilter !== 'all' || datePreset !== 'all') && (
            <button
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
                setDatePreset('all');
                setFromDate('');
                setToDate('');
              }}
              className="text-akr-gold hover:underline font-semibold cursor-pointer"
            >
              Reset All Filters
            </button>
          )}
        </div>
      </div>

      {/* Consumers Table */}
      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-[#141417] border border-zinc-800 text-zinc-400">
          <Users className="w-10 h-10 mx-auto text-zinc-600 mb-2" />
          <p className="text-sm font-semibold">No consumers found matching criteria.</p>
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          <div className="hidden lg:block overflow-x-auto rounded-2xl border border-zinc-800 bg-[#121214] shadow-sm">
            <table className="w-full text-left text-xs text-zinc-200">
              <thead className="bg-[#18181B] text-zinc-400 uppercase text-[10px] tracking-wider border-b border-zinc-800 select-none">
                <tr>
                  <th className="py-3 px-4">Consumer Details</th>
                  <th className="py-3 px-4">Customer ID</th>
                  <th className="py-3 px-4">Mobile & Email</th>
                  <th className="py-3 px-4">Password</th>
                  <th className="py-3 px-4">Approved Limit</th>
                  <th className="py-3 px-4">Active Dues</th>
                  <th className="py-3 px-4">Available to Borrow</th>
                  <th className="py-3 px-4">Active Plans</th>
                  <th className="py-3 px-4">Next EMI</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60 font-sans">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-zinc-800/30 transition-colors">
                    <td className="py-3.5 px-4 font-bold text-white">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full bg-akr-gold/15 text-akr-gold font-bold flex items-center justify-center text-xs">
                          {c.name.charAt(0)}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span>{c.name}</span>
                            {c.cardStatus === 'suspended' && (
                              <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">
                                Suspended
                              </span>
                            )}
                          </div>
                          {c.status === 'inactive' && (
                            <span className="block text-[10px] text-zinc-500 font-normal">Inactive</span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-zinc-300">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-white">{c.accountNumber}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(c.accountNumber, `id-${c.id}`)}
                          className="text-zinc-500 hover:text-akr-gold transition-colors p-1"
                          title="Copy Customer ID"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {copiedField === `id-${c.id}` && (
                          <span className="text-[10px] text-emerald-400 font-sans">Copied!</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-zinc-300">
                      <div className="flex items-center gap-1">
                        <span className="font-mono">{c.mobile}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(c.mobile, `mob-${c.id}`)}
                          className="text-zinc-500 hover:text-akr-gold transition-colors p-0.5"
                          title="Copy Mobile"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="text-[10px] text-zinc-500">{c.email}</div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-zinc-300">
                      <div className="inline-flex items-center gap-1.5 bg-[#18181D] px-2.5 py-1 rounded-lg border border-zinc-800">
                        <Lock className="w-3 h-3 text-akr-gold flex-shrink-0" />
                        <span className="text-[11px] font-semibold text-zinc-200">
                          {showPasswordMap[c.id] ? (c.passwordHash || 'Demo@123') : '••••••••'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setShowPasswordMap((prev) => ({ ...prev, [c.id]: !prev[c.id] }))
                          }
                          className="text-zinc-400 hover:text-white p-0.5 ml-0.5 transition-colors"
                          title={showPasswordMap[c.id] ? 'Hide Password' : 'Show Password'}
                        >
                          {showPasswordMap[c.id] ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(c.passwordHash || 'Demo@123', `pass-${c.id}`)}
                          className="text-zinc-400 hover:text-akr-gold p-0.5 transition-colors"
                          title="Copy Password"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {copiedField === `pass-${c.id}` && (
                          <span className="text-[9px] text-emerald-400 font-sans">Copied!</span>
                        )}
                      </div>
                    </td>

                    {/* Approved Limit & LTV % */}
                    <td className="py-3.5 px-4 font-mono text-zinc-200">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-white text-xs">{formatCurrency(c.creditLimit || 50000)}</span>
                        <button
                          type="button"
                          onClick={() => openQuickLimitModal(c)}
                          className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-akr-gold/15 text-akr-gold hover:bg-akr-gold/30 border border-akr-gold/30 transition-all cursor-pointer"
                          title="Upgrade / Adjust Credit Limit"
                        >
                          Upgrade
                        </button>
                      </div>
                      {(() => {
                        const ltv = calculateLtvSummary(c.creditLimit || 50000, c.ltvLimitPercent ?? c.itvLimitPercent, c.totalOutstanding || 0);
                        return (
                          <span className="block text-[10px] text-sky-300 mt-0.5">
                            LTV: {ltv.ltvPercent}% ({formatCurrency(ltv.usableLimit)})
                          </span>
                        );
                      })()}
                    </td>

                    {/* Active Dues */}
                    <td className="py-3.5 px-4 font-bold text-akr-gold font-sans">
                      {formatCurrency(c.totalOutstanding)}
                    </td>

                    {/* Available to Borrow */}
                    <td className="py-3.5 px-4 font-sans">
                      {(() => {
                        const ltv = calculateLtvSummary(c.creditLimit || 50000, c.ltvLimitPercent ?? c.itvLimitPercent, c.totalOutstanding || 0);
                        const available = ltv.availableCredit;
                        const availPct = Math.max(0, 100 - ltv.usagePercent);
                        return (
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className={`font-extrabold text-xs ${available > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                                {formatCurrency(available)}
                              </span>
                              {available > 0 ? (
                                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                                  {availPct}% left
                                </span>
                              ) : (
                                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-red-500/15 text-red-400 border border-red-500/30">
                                  Full
                                </span>
                              )}
                            </div>
                            <div className="w-24 h-1.5 bg-zinc-800 rounded-full mt-1.5 overflow-hidden">
                              <div
                                className={`h-full ${available > 0 ? 'bg-emerald-500' : 'bg-red-500'}`}
                                style={{ width: `${availPct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })()}
                    </td>

                    {/* Active Plans */}
                    <td className="py-3.5 px-4 text-zinc-300">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openView(c)}
                          className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 font-mono text-[11px] text-zinc-300 hover:text-white transition-colors cursor-pointer"
                          title="Click to view & edit this customer's EMI plans"
                        >
                          {c.activePlansCount} {c.activePlansCount === 1 ? 'plan' : 'plans'}
                        </button>
                        {c.cardStatus === 'suspended' ? (
                          <button
                            type="button"
                            onClick={() => navigate('/admin/suspended-users')}
                            className="px-2 py-0.5 rounded bg-zinc-800/80 hover:bg-amber-500/20 border border-amber-500/40 text-amber-400 text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                            title="Privilege Card Suspended — Click to review & reactivate in Suspended Users"
                          >
                            <Ban className="w-3 h-3 text-amber-400" />
                            <span>Suspended · Reactivate</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openAddDues(c)}
                            className="px-2 py-0.5 rounded bg-akr-gold/15 text-akr-gold hover:bg-akr-gold/30 border border-akr-gold/40 text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer"
                            title="Add an EMI or Loan plan to this consumer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>+ Add EMI</span>
                          </button>
                        )}
                      </div>
                    </td>

                    {/* Next EMI */}
                    <td className="py-3.5 px-4 text-zinc-300">
                      <div className="font-semibold text-white">
                        {c.nextEmiAmount > 0 ? formatCurrency(c.nextEmiAmount) : '-'}
                      </div>
                      <div className="text-[10px] text-zinc-500">
                        {c.nextEmiDate ? formatDisplayDate(c.nextEmiDate) : ''}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge status={c.status === 'inactive' ? 'Inactive' : c.dueStatus} size="sm" />
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {c.cardStatus === 'suspended' ? (
                          <button
                            type="button"
                            onClick={() => openAddDues(c)}
                            className="p-1.5 rounded-lg text-amber-400/60 hover:text-amber-400 hover:bg-amber-500/10 transition-colors cursor-pointer"
                            title="Card Suspended: Cannot assign EMI"
                          >
                            <Ban className="w-4 h-4 text-amber-400" />
                          </button>
                        ) : (
                          <button
                            onClick={() => openAddDues(c)}
                            className="p-1.5 rounded-lg text-akr-gold hover:text-white hover:bg-akr-gold/20 transition-colors cursor-pointer"
                            title="Add EMI / Loan Plan"
                          >
                            <PlusCircle className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          onClick={() => setLedgerConsumer(c)}
                          className="p-1.5 rounded-lg text-akr-gold/90 hover:text-akr-gold hover:bg-akr-gold/15 transition-colors cursor-pointer"
                          title="Open Customer EMI & Payment Ledger"
                        >
                          <BookOpen className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => openView(c)}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                          title="View Full Profile & Credentials"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => openEdit(c)}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-akr-gold hover:bg-zinc-800 transition-colors cursor-pointer"
                          title="Edit Consumer & Password"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setConsumerToDelete(c)}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-zinc-800 transition-colors cursor-pointer"
                          title="Delete Consumer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet Stacked Cards View (Responsive design) */}
          <div className="lg:hidden space-y-3">
            {filtered.map((c) => (
              <div
                key={c.id}
                className="p-4 rounded-xl bg-[#141417] border border-zinc-800 shadow-sm space-y-3 text-left"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full bg-akr-gold/15 text-akr-gold font-bold flex items-center justify-center text-xs">
                      {c.name.charAt(0)}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-xs font-bold text-white">{c.name}</h4>
                        {c.cardStatus === 'suspended' && (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">
                            Suspended
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[10px] font-mono text-akr-gold font-semibold">{c.accountNumber}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(c.accountNumber, `m-id-${c.id}`)}
                          className="text-zinc-500 hover:text-akr-gold p-0.5"
                          title="Copy ID"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        {copiedField === `m-id-${c.id}` && (
                          <span className="text-[9px] text-emerald-400">Copied</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <StatusBadge status={c.status === 'inactive' ? 'Inactive' : c.dueStatus} size="sm" />
                </div>

                {/* Password row for mobile */}
                <div className="p-2 rounded-lg bg-[#18181D] border border-zinc-800/80 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5">
                    <Lock className="w-3 h-3 text-akr-gold flex-shrink-0" />
                    <span className="text-[10px] text-zinc-400 uppercase font-bold">Password:</span>
                    <span className="font-mono text-zinc-200 font-semibold text-xs">
                      {showPasswordMap[c.id] ? (c.passwordHash || 'Demo@123') : '••••••••'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setShowPasswordMap((prev) => ({ ...prev, [c.id]: !prev[c.id] }))
                      }
                      className="p-1 text-zinc-400 hover:text-white"
                      title={showPasswordMap[c.id] ? 'Hide' : 'Show'}
                    >
                      {showPasswordMap[c.id] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy(c.passwordHash || 'Demo@123', `m-pass-${c.id}`)}
                      className="p-1 text-zinc-400 hover:text-akr-gold"
                      title="Copy Password"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {copiedField === `m-pass-${c.id}` && (
                      <span className="text-[9px] text-emerald-400">Copied</span>
                    )}
                  </div>
                </div>

                {/* Financial Summary Card for Mobile */}
                {(() => {
                  const limit = Number(c.creditLimit) || 50000;
                  const dues = Number(c.totalOutstanding) || 0;
                  const available = Math.max(0, limit - dues);
                  const availPct = limit > 0 ? Math.round((available / limit) * 100) : 0;
                  return (
                    <div className="p-2.5 rounded-xl bg-[#18181D] border border-zinc-800/80 space-y-2">
                      <div className="grid grid-cols-3 gap-2 text-xs items-center">
                        <div>
                          <span className="text-[9px] text-zinc-400 uppercase font-semibold block">Limit</span>
                          <div className="flex items-center gap-1">
                            <span className="font-bold text-white text-xs">{formatCurrency(limit)}</span>
                            <button
                              type="button"
                              onClick={() => openQuickLimitModal(c)}
                              className="text-[9px] text-akr-gold hover:underline font-bold"
                            >
                              Edit
                            </button>
                          </div>
                        </div>
                        <div className="border-x border-zinc-800 px-1 text-center">
                          <span className="text-[9px] text-zinc-400 uppercase font-semibold block">Active Dues</span>
                          <span className="font-bold text-akr-gold text-xs">{formatCurrency(dues)}</span>
                        </div>
                        <div className="text-right">
                          <span className="text-[9px] text-emerald-400 uppercase font-semibold block">Can Borrow</span>
                          <span className="font-extrabold text-emerald-400 text-xs">{formatCurrency(available)}</span>
                        </div>
                      </div>
                      <div className="h-1 w-full bg-zinc-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${available > 0 ? 'bg-emerald-500' : 'bg-red-500'}`}
                          style={{ width: `${availPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-zinc-800">
                  <div>
                    <span className="text-[10px] text-zinc-500 uppercase block">Plans</span>
                    <span className="font-semibold text-zinc-300">
                      {c.activePlansCount} active {c.activePlansCount === 1 ? 'plan' : 'plans'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-zinc-500 uppercase block">Next EMI</span>
                    <span className="font-bold text-white">
                      {c.nextEmiAmount > 0 ? formatCurrency(c.nextEmiAmount) : 'None'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-zinc-800">
                  <span className="text-[11px] text-zinc-400 font-mono">{c.mobile}</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {c.cardStatus === 'suspended' ? (
                      <button
                        type="button"
                        onClick={() => navigate('/admin/suspended-users')}
                        className="px-2 py-1 rounded bg-zinc-800 hover:bg-amber-500/20 border border-amber-500/40 text-amber-400 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        title="Open Suspended Users page to reactivate"
                      >
                        <Ban className="w-3 h-3 text-amber-400" />
                        Reactivate
                      </button>
                    ) : (
                      <button
                        onClick={() => openAddDues(c)}
                        className="px-2.5 py-1 rounded bg-akr-gold/15 text-akr-gold text-xs font-bold flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        Add EMI
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setLedgerConsumer(c)}
                      className="px-2.5 py-1 rounded bg-[#1E1B13] border border-akr-gold/40 text-akr-gold text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <BookOpen className="w-3 h-3" />
                      Ledger
                    </button>
                    <button
                      onClick={() => openView(c)}
                      className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-200 text-xs font-semibold"
                    >
                      View
                    </button>
                    <button
                      onClick={() => openEdit(c)}
                      className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-300 text-xs font-semibold"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => setConsumerToDelete(c)}
                      className="px-2 py-1 rounded bg-red-950/40 text-red-400 text-xs font-semibold"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Add / Edit Consumer Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title={editingConsumer ? 'Edit Consumer' : 'Register New Consumer'}
      >
        <form onSubmit={handleSubmit(handleCreateOrUpdate)} className="space-y-3.5 text-left">
          {formError && (
            <div className="p-3 rounded-xl bg-red-950/60 border border-red-800/60 text-xs text-red-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <InputField
            label="Full Name"
            placeholder="Full name as per Aadhaar"
            error={errors.name?.message}
            {...register('name')}
          />

          <InputField
            label="10-Digit Mobile Number"
            placeholder="9876543210"
            error={errors.mobile?.message}
            {...register('mobile')}
          />

          <InputField
            label="Email Address"
            type="email"
            placeholder="rahul@example.com"
            error={errors.email?.message}
            {...register('email')}
          />

          <InputField
            label="Customer ID / Account Number (for Login) *"
            placeholder="e.g. AKR10004821 or CUST101"
            error={errors.accountNumber?.message}
            {...register('accountNumber')}
          />

          {/* Password Field with View/Hide & Generator */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-zinc-400 uppercase">
                Login Password (for Consumer App) *
              </label>
              <button
                type="button"
                onClick={generatePassword}
                className="text-[11px] text-akr-gold hover:underline flex items-center gap-1 font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Generate Password</span>
              </button>
            </div>
            <div className="relative">
              <input
                type={showModalPassword ? 'text' : 'password'}
                placeholder="Enter password (e.g. Demo@123)"
                className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-akr-gold font-mono pr-12"
                {...register('password')}
              />
              <button
                type="button"
                onClick={() => setShowModalPassword(!showModalPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-white transition-colors"
                title={showModalPassword ? 'Hide Password' : 'Show Password'}
              >
                {showModalPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {errors.password && (
              <p className="text-[11px] text-red-400 mt-1">{errors.password.message}</p>
            )}
            <p className="text-[10px] text-zinc-500">
              Customer can log in using their Customer ID, Mobile, or Email and this password.
            </p>
          </div>

          <InputField
            label="Residential Address"
            placeholder="Full street address and city"
            error={errors.address?.message}
            {...register('address')}
          />

          {/* Approved Credit Limit */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-zinc-400 uppercase">
                Approved Credit Limit (₹) *
              </label>
              <span className="text-[10px] text-zinc-500 font-mono">Max borrowing balance</span>
            </div>
            <input
              type="number"
              placeholder="e.g. 50000"
              className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-akr-gold font-mono font-bold"
              {...register('creditLimit')}
            />
            {errors.creditLimit && (
              <p className="text-[11px] text-red-400 mt-1">{errors.creditLimit.message}</p>
            )}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {[30000, 50000, 75000, 100000, 150000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setValue('creditLimit', amt)}
                  className="px-2 py-0.5 rounded text-[10px] font-mono bg-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-700 border border-zinc-700 transition-colors"
                >
                  ₹{amt.toLocaleString('en-IN')}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-zinc-400 uppercase mb-1">
              Account Status
            </label>
            <select
              {...register('status')}
              className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl p-2.5 text-xs outline-none focus:border-akr-gold"
            >
              <option value="active">Active (Can log in & pay)</option>
              <option value="inactive">Inactive (Suspended)</option>
            </select>
          </div>

          <div className="pt-3">
            <GoldButton type="submit" isLoading={isSubmitting}>
              {editingConsumer ? 'Save Changes & Update Credentials' : 'Register Consumer & Proceed to Add EMIs'}
            </GoldButton>
          </div>
        </form>
      </Modal>

      {/* Add / Edit EMI Dues Plan Modal for Specific Consumer */}
      {targetConsumerForDues && (
        <Modal
          isOpen={isAddDuesModalOpen}
          onClose={() => {
            setIsAddDuesModalOpen(false);
            setEditingDuesPlan(null);
          }}
          title={
            editingDuesPlan
              ? `Edit EMI Plan: ${editingDuesPlan.title} (${targetConsumerForDues.name})`
              : `Assign EMI Plan to ${targetConsumerForDues.name}`
          }
          maxWidth="lg"
          zIndexClass="z-[120]"
        >
          <form onSubmit={duesForm.handleSubmit(handleCreateDuesPlan, handleDuesFormValidationError)} className="space-y-4 text-left">
            {/* Consumer Context & Credit Limit Management Dashboard */}
            {(() => {
              const consumerCreditLimit = Number(targetConsumerForDues.creditLimit) || 0;
              const consumerOutstanding = Number(targetConsumerForDues.totalOutstanding) || 0;
              const adjustedOutstanding = editingDuesPlan
                ? Math.max(0, consumerOutstanding - (Number(editingDuesPlan.outstandingAmount) || 0))
                : consumerOutstanding;
              const ltv = calculateLtvSummary(
                consumerCreditLimit,
                targetConsumerForDues.ltvLimitPercent ?? targetConsumerForDues.itvLimitPercent,
                adjustedOutstanding
              );
              const availableCredit = ltv.availableCredit;
              const principalNum = Number(duesPrincipal) || 0;
              const isLimitExceeded = principalNum > availableCredit;
              const shortfall = Math.max(0, principalNum - availableCredit);
              const recommendedLimit = Math.ceil(((adjustedOutstanding + principalNum) * 100) / ltv.ltvPercent);

              return (
                <div className="space-y-3">
                  {/* Card Suspended Enforcement Banner */}
                  {targetConsumerForDues.cardStatus === 'suspended' && (
                    <div className="p-3.5 rounded-xl bg-amber-950/70 border-2 border-amber-500/70 text-amber-200 text-xs space-y-1 shadow-lg">
                      <div className="flex items-center gap-2">
                        <Ban className="w-5 h-5 text-amber-400 flex-shrink-0" />
                        <h5 className="font-bold text-white text-sm">Privilege Card Currently Suspended</h5>
                      </div>
                      <p className="text-amber-200/90 text-[11px] leading-relaxed">
                        This customer's Privilege Card has been suspended by store administration. Creating or assigning new EMI plans is <strong>completely blocked</strong> until the card is reactivated under "Suspended Users".
                      </p>
                    </div>
                  )}

                  {/* Account Header with Limit Metrics */}
                  <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#18181C] to-[#121215] border border-zinc-800 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <div>
                        <span className="text-[10px] text-zinc-400 uppercase block font-medium">Customer</span>
                        <span className="font-bold text-white text-sm">{targetConsumerForDues.name}</span>
                        <span className="text-[11px] text-zinc-500 font-mono block">{targetConsumerForDues.accountNumber}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setNewCreditLimitInput(String(consumerCreditLimit || 50000));
                            setIsUpgradingLimit(!isUpgradingLimit);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-akr-gold/15 hover:bg-akr-gold/25 border border-akr-gold/40 text-akr-gold text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <TrendingUp className="w-3.5 h-3.5" />
                          <span>{isUpgradingLimit ? 'Close Upgrade' : 'Upgrade Limit'}</span>
                        </button>
                      </div>
                    </div>

                    {/* 3 Metric Pills: Total Limit | Active Dues | Available Balance */}
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-zinc-800 text-center">
                      <div className="p-2 rounded-lg bg-black/40 border border-zinc-800">
                        <span className="text-[9px] uppercase tracking-wider text-zinc-400 block font-medium">Total Credit Limit</span>
                        <span className="text-xs font-bold text-white font-mono">{formatCurrency(consumerCreditLimit)}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-black/40 border border-zinc-800">
                        <span className="text-[9px] uppercase tracking-wider text-zinc-400 block font-medium">Active Dues</span>
                        <span className="text-xs font-bold text-amber-400 font-mono">{formatCurrency(adjustedOutstanding)}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-black/40 border border-zinc-800">
                        <span className="text-[9px] uppercase tracking-wider text-zinc-400 block font-medium">Available Balance</span>
                        <span className={`text-xs font-bold font-mono ${availableCredit >= principalNum && availableCredit > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {formatCurrency(availableCredit)}
                        </span>
                      </div>
                    </div>

                    {/* Inline Upgrade Limit Drawer */}
                    {isUpgradingLimit && (
                      <div className="mt-3 p-3 rounded-xl bg-[#141418] border border-akr-gold/40 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-akr-gold flex items-center gap-1.5 uppercase tracking-wider">
                            <ArrowUpCircle className="w-4 h-4" /> Upgrade Customer Credit Limit
                          </span>
                          <button
                            type="button"
                            onClick={() => setIsUpgradingLimit(false)}
                            className="text-zinc-500 hover:text-white text-xs cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <p className="text-[11px] text-zinc-400 leading-relaxed">
                          Increasing the credit limit instantly expands the available EMI balance for {targetConsumerForDues.name}, allowing higher purchase amounts.
                        </p>

                        <div className="flex items-center gap-2">
                          <div className="relative flex-1">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-akr-gold font-bold text-xs">₹</span>
                            <input
                              type="number"
                              value={newCreditLimitInput}
                              onChange={(e) => setNewCreditLimitInput(e.target.value)}
                              placeholder="e.g. 60000"
                              className="w-full bg-[#1A1A1E] border border-zinc-700 text-white rounded-lg pl-7 pr-3 py-2 text-xs outline-none focus:border-akr-gold font-mono"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleUpgradeCreditLimit()}
                            disabled={isSavingLimitUpgrade || !newCreditLimitInput}
                            className="px-4 py-2 rounded-lg bg-akr-gold hover:bg-amber-400 text-black font-bold text-xs transition-colors disabled:opacity-50 cursor-pointer flex items-center gap-1.5 shadow"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{isSavingLimitUpgrade ? 'Saving...' : 'Apply Upgrade'}</span>
                          </button>
                        </div>

                        {/* Quick Presets */}
                        <div className="flex items-center gap-1.5 flex-wrap pt-1">
                          <span className="text-[10px] text-zinc-500">Quick Limits:</span>
                          {[50000, 75000, 100000, recommendedLimit]
                            .filter((val, idx, arr) => val > consumerCreditLimit && arr.indexOf(val) === idx)
                            .map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => {
                                  setNewCreditLimitInput(String(preset));
                                  handleUpgradeCreditLimit(preset);
                                }}
                                className="text-[10px] bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white px-2 py-0.5 rounded border border-zinc-700 transition-colors"
                              >
                                {preset === recommendedLimit ? `Min Required (${formatCurrency(preset)})` : formatCurrency(preset)}
                              </button>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Limit Upgrade Success Feedback */}
                  {upgradeSuccessMsg && (
                    <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-800/60 text-xs text-emerald-300 flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 flex-shrink-0" />
                      <span>{upgradeSuccessMsg}</span>
                    </div>
                  )}

                  {/* Credit Limit Exceeded Warning */}
                  {isLimitExceeded && (
                    <div className="p-3.5 rounded-xl bg-amber-950/70 border-2 border-amber-500/70 text-amber-200 text-xs space-y-2.5 shadow-lg">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <p className="font-bold text-white text-sm">Credit Limit Exceeded!</p>
                          <p className="text-amber-200/95 leading-relaxed">
                            This customer has an available balance of <strong>{formatCurrency(availableCredit)}</strong> (approved limit {formatCurrency(consumerCreditLimit)} minus active dues {formatCurrency(adjustedOutstanding)}).
                            The requested EMI principal of <strong>{formatCurrency(principalNum)}</strong> exceeds this limit by <strong className="text-red-400">{formatCurrency(shortfall)}</strong>.
                          </p>
                          <p className="text-zinc-400 text-[11px]">
                            AKR Store financing policy does not allow assigning this plan until the customer has sufficient available balance or their credit limit is upgraded.
                          </p>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-amber-500/30 space-y-3">
                        <div className="flex flex-wrap items-center gap-2.5">
                          {/* Option 1: Direct Required Upgrade Button */}
                          <button
                            type="button"
                            onClick={() => handleUpgradeCreditLimit(recommendedLimit)}
                            disabled={isSavingLimitUpgrade}
                            className="px-4 py-2 rounded-xl bg-gradient-to-r from-akr-gold to-amber-400 hover:brightness-110 active:scale-95 text-black font-extrabold text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-gold-glow disabled:opacity-50"
                          >
                            <ArrowUpCircle className="w-4 h-4 stroke-[2.5]" />
                            <span>
                              {isSavingLimitUpgrade ? 'Upgrading...' : `Upgrade Credit Limit to ${formatCurrency(recommendedLimit)}`}
                            </span>
                          </button>

                          {/* Option 2: Custom Manual Upgrade Button Toggle */}
                          <button
                            type="button"
                            onClick={() => {
                              setShowCustomUpgradeInput(!showCustomUpgradeInput);
                              if (!newCreditLimitInput) {
                                setNewCreditLimitInput(String(recommendedLimit));
                              }
                            }}
                            className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                              showCustomUpgradeInput
                                ? 'bg-zinc-800 text-white border-zinc-500 shadow-inner'
                                : 'bg-black/60 text-akr-gold border-akr-gold/50 hover:bg-zinc-900 hover:border-akr-gold'
                            }`}
                          >
                            <TrendingUp className="w-4 h-4" />
                            <span>{showCustomUpgradeInput ? 'Hide Custom Option' : 'Custom Upgrade Option...'}</span>
                          </button>
                        </div>

                        {/* Custom Upgrade Input & Quick Chips (Option 2 Content) */}
                        {showCustomUpgradeInput && (
                          <div className="p-3.5 rounded-xl bg-black/80 border border-akr-gold/50 space-y-2.5">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-bold text-akr-gold uppercase tracking-wider flex items-center gap-1.5">
                                <span>Enter Custom Credit Limit Manually</span>
                              </span>
                              <span className="text-[10px] text-zinc-400 font-mono">
                                Min Required: {formatCurrency(recommendedLimit)}
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              <div className="relative flex-1">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-akr-gold font-bold text-xs">₹</span>
                                <input
                                  type="number"
                                  min={recommendedLimit}
                                  value={newCreditLimitInput}
                                  onChange={(e) => setNewCreditLimitInput(e.target.value)}
                                  placeholder={`e.g. ${recommendedLimit}`}
                                  className="w-full bg-[#1A1A1E] border border-zinc-700 text-white rounded-lg pl-7 pr-3 py-2 text-xs outline-none focus:border-akr-gold font-mono font-bold"
                                  autoFocus
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => handleUpgradeCreditLimit()}
                                disabled={isSavingLimitUpgrade || !newCreditLimitInput || Number(newCreditLimitInput) <= 0}
                                className="px-4 py-2 rounded-lg bg-akr-gold hover:bg-amber-400 text-black font-extrabold text-xs transition-colors disabled:opacity-50 cursor-pointer flex items-center gap-1.5 shadow"
                              >
                                <Check className="w-3.5 h-3.5 stroke-[3]" />
                                <span>{isSavingLimitUpgrade ? 'Saving...' : 'Apply Custom Limit'}</span>
                              </button>
                            </div>

                            {/* Quick Preset Chips */}
                            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                              <span className="text-[10px] text-zinc-400">Quick options:</span>
                              {[recommendedLimit, 60000, 75000, 100000, 150000]
                                .filter((val, idx, arr) => val >= recommendedLimit && arr.indexOf(val) === idx)
                                .map((val) => (
                                  <button
                                    key={val}
                                    type="button"
                                    onClick={() => {
                                      setNewCreditLimitInput(String(val));
                                      handleUpgradeCreditLimit(val);
                                    }}
                                    className={`text-[10px] px-2 py-0.5 rounded font-mono transition-colors ${
                                      val === recommendedLimit
                                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold hover:bg-amber-500/30'
                                        : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white border border-zinc-700'
                                    }`}
                                  >
                                    {val === recommendedLimit ? `Exact (${formatCurrency(val)})` : formatCurrency(val)}
                                  </button>
                                ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {duesFormError && (
              <div className="p-3 rounded-xl bg-red-950/60 border border-red-800/60 text-xs text-red-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{duesFormError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-zinc-400 uppercase">
                    Plan Type *
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsCreatingPlanType(true)}
                    className="text-[11px] font-bold text-akr-gold hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>+ Add Custom Type</span>
                  </button>
                </div>
                <select
                  {...duesForm.register('planTypeId')}
                  onChange={(e) => {
                    if (e.target.value === '__custom__') {
                      setIsCreatingPlanType(true);
                    } else {
                      duesForm.setValue('planTypeId', e.target.value);
                    }
                  }}
                  className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl p-2.5 text-xs outline-none focus:border-akr-gold cursor-pointer"
                >
                  <option value="" disabled>Select an EMI Plan Type...</option>
                  {planTypes.map((pt) => (
                    <option key={pt.id} value={pt.id}>
                      {pt.name} ({pt.category})
                    </option>
                  ))}
                  <option value="__custom__" className="text-akr-gold font-bold">
                    + Type & Add Custom EMI Type...
                  </option>
                </select>
                {duesForm.formState.errors.planTypeId && (
                  <p className="text-[10px] text-red-400 mt-1">{duesForm.formState.errors.planTypeId.message}</p>
                )}

                {/* Inline Custom EMI Type Creator */}
                {isCreatingPlanType && (
                  <div className="mt-2.5 p-3 rounded-xl bg-[#141418] border border-akr-gold/40 space-y-2.5 shadow-xl animate-fadeIn">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-akr-gold uppercase tracking-wider flex items-center gap-1">
                        <Plus className="w-3 h-3" /> Custom EMI Plan Type
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsCreatingPlanType(false);
                          setNewPlanTypeName('');
                        }}
                        className="text-zinc-500 hover:text-white text-xs cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="space-y-2">
                      <input
                        type="text"
                        value={newPlanTypeName}
                        onChange={(e) => setNewPlanTypeName(e.target.value)}
                        placeholder="Enter EMI Type Name (e.g. Bridal Saree EMI, Gold Loan EMI)"
                        className="w-full bg-[#1A1A1E] border border-zinc-700 text-white rounded-lg px-3 py-2 text-xs outline-none focus:border-akr-gold"
                        autoFocus
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-zinc-400 uppercase mb-0.5 font-bold">
                            Category
                          </label>
                          <select
                            value={newPlanTypeCategory}
                            onChange={(e) => setNewPlanTypeCategory(e.target.value as PlanCategory)}
                            className="w-full bg-[#1A1A1E] border border-zinc-700 text-white rounded-lg px-2 py-1.5 text-xs outline-none focus:border-akr-gold cursor-pointer"
                          >
                            <option value="SAREE_EMI">Saree EMI</option>
                            <option value="PRODUCT_PURCHASE">Product Purchase</option>
                            <option value="RETAIL_PURCHASE">Retail Purchase</option>
                            <option value="CUSTOM_STORE">Custom Store</option>
                            <option value="LOAN_EMI">Loan EMI</option>
                            <option value="CARD_EMI">Card EMI</option>
                            <option value="OTHER">Other</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] text-zinc-400 uppercase mb-0.5 font-bold">
                            Action
                          </label>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={handleSaveCustomPlanType}
                              disabled={isSavingPlanType || !newPlanTypeName.trim()}
                              className="flex-1 py-1.5 rounded-lg bg-akr-gold hover:bg-amber-400 text-black font-bold text-xs transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1 shadow-sm"
                            >
                              <Check className="w-3 h-3" />
                              <span>{isSavingPlanType ? 'Saving...' : 'Save & Select'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIsCreatingPlanType(false);
                                setNewPlanTypeName('');
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white text-xs cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <InputField
                  label="Plan Title *"
                  placeholder="e.g. Personal Loan EMI / AKR Card EMI"
                  error={duesForm.formState.errors.title?.message}
                  {...duesForm.register('title')}
                />
              </div>
            </div>

            <div>
              <InputField
                label="Reference Number *"
                placeholder="e.g. LN-2026-8812 / CRD-4019"
                error={duesForm.formState.errors.referenceNumber?.message}
                {...duesForm.register('referenceNumber')}
              />
            </div>

            {/* Base Loan Principal & Processing Fee */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InputField
                label="Principal Amount (₹) *"
                type="number"
                placeholder="15000"
                error={duesForm.formState.errors.principal?.message}
                {...duesForm.register('principal')}
              />
              <InputField
                label="Processing Fee (₹) *"
                type="number"
                placeholder="500"
                error={duesForm.formState.errors.processingFee?.message}
                {...duesForm.register('processingFee')}
              />
            </div>

            {/* Smart EMI & Tenure Calculator (6, 9, 11, 12, 24, 36 mo + Custom months & % p.a.) */}
            {/* Smart EMI & Tenure Calculator (4, 6, 8, 10, 12, 16, 20, 26 wks + Custom weeks, 0% interest) */}
            <EmiTenureCalculator
              key={editingDuesPlan ? editingDuesPlan.id : 'new'}
              principal={duesPrincipal}
              processingFee={duesFee}
              onApplyCalculation={handleApplyEmiCalculation}
              defaultTenure={editingDuesPlan?.tenureWeeks || editingDuesPlan?.tenureMonths || 12}
              defaultInterestRate={0}
            />

            {/* Synced Breakdown & Installment Terms */}
            <div className="p-3.5 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-akr-gold uppercase tracking-wider block">
                  Final Terms & Schedule (Auto-Filled)
                </span>
                <span className="text-[10px] text-zinc-400">
                  Values prefilled by calculator, editable if needed
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <InputField
                  label="Interest Amount (₹) *"
                  type="number"
                  placeholder="0"
                  error={duesForm.formState.errors.interest?.message}
                  {...duesForm.register('interest')}
                />
                <InputField
                  label="Weekly EMI Amount (₹) *"
                  type="number"
                  placeholder="2000"
                  error={duesForm.formState.errors.emiAmount?.message}
                  {...duesForm.register('emiAmount')}
                />
                <div className="p-2.5 rounded-lg bg-black/60 border border-zinc-700/80 flex flex-col justify-center">
                  <span className="text-[10px] text-zinc-400 uppercase">Total Outstanding</span>
                  <span className="font-bold text-base text-akr-gold">
                    {formatCurrency(calculatedTotalOutstanding)}
                  </span>
                </div>
              </div>

              {/* Next Due Date with Quick Select Chips */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-zinc-400 uppercase">
                    First Weekly EMI Due Date *
                  </label>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-zinc-500 mr-1">Quick Set:</span>
                    <button
                      type="button"
                      onClick={() => handleQuickDueDate('7d')}
                      className="text-[10px] bg-zinc-800 hover:bg-zinc-700 text-zinc-300 px-2 py-0.5 rounded transition-colors"
                    >
                      +7 Days (1 Wk)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickDueDate('14d')}
                      className="text-[10px] bg-zinc-800 hover:bg-zinc-700 text-zinc-300 px-2 py-0.5 rounded transition-colors"
                    >
                      +14 Days (2 Wks)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickDueDate('21d')}
                      className="text-[10px] bg-zinc-800 hover:bg-zinc-700 text-zinc-300 px-2 py-0.5 rounded transition-colors"
                    >
                      +21 Days (3 Wks)
                    </button>
                  </div>
                </div>
                <InputField
                  type="date"
                  error={duesForm.formState.errors.nextEmiDate?.message}
                  {...duesForm.register('nextEmiDate')}
                />
              </div>

              {/* Installments & Tenure Count */}
              <div className="grid grid-cols-3 gap-2.5 pt-1">
                <InputField
                  label="Total Weekly EMIs *"
                  type="number"
                  placeholder="12"
                  error={duesForm.formState.errors.totalEmis?.message}
                  {...duesForm.register('totalEmis')}
                />
                <InputField
                  label="Remaining EMIs *"
                  type="number"
                  placeholder="12"
                  error={duesForm.formState.errors.remainingEmis?.message}
                  {...duesForm.register('remainingEmis')}
                />
                <InputField
                  label="Tenure (Weeks) *"
                  type="number"
                  placeholder="12"
                  error={duesForm.formState.errors.tenureWeeks?.message || duesForm.formState.errors.tenureMonths?.message}
                  {...duesForm.register('tenureWeeks')}
                />
              </div>
            </div>

            {duesFormError && (
              <div className="p-3 rounded-xl bg-red-950/60 border border-red-800/60 text-xs text-red-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{duesFormError}</span>
              </div>
            )}

            {(() => {
              const consumerCreditLimit = Number(targetConsumerForDues.creditLimit) || 0;
              const consumerOutstanding = Number(targetConsumerForDues.totalOutstanding) || 0;
              const adjustedOutstanding = editingDuesPlan
                ? Math.max(0, consumerOutstanding - (Number(editingDuesPlan.outstandingAmount) || 0))
                : consumerOutstanding;
              const ltv = calculateLtvSummary(
                consumerCreditLimit,
                targetConsumerForDues.ltvLimitPercent ?? targetConsumerForDues.itvLimitPercent,
                adjustedOutstanding
              );
              const availableCredit = ltv.availableCredit;
              const principalNum = Number(duesPrincipal) || 0;
              const isLimitExceeded = principalNum > availableCredit;
              const isSuspended =
                !editingDuesPlan &&
                (targetConsumerForDues.cardStatus === 'suspended' ||
                  targetConsumerForDues.status === 'blocked' ||
                  targetConsumerForDues.status === 'inactive');

              return (
                <div className="pt-2">
                  <GoldButton
                    type="submit"
                    disabled={isLimitExceeded || isSuspended || duesForm.formState.isSubmitting}
                    isLoading={duesForm.formState.isSubmitting}
                  >
                    {isSuspended
                      ? 'Cannot Assign — Privilege Card Suspended'
                      : isLimitExceeded
                      ? `Cannot Assign — Exceeds Credit Limit (${formatCurrency(availableCredit)} Available)`
                      : editingDuesPlan
                      ? 'Save & Update EMI Plan'
                      : 'Assign & Activate EMI Plan'}
                  </GoldButton>
                </div>
              );
            })()}
          </form>
        </Modal>
      )}

      {/* In-App Delete Confirmation Modal */}
      {consumerToDelete && (
        <Modal
          isOpen={!!consumerToDelete}
          onClose={() => setConsumerToDelete(null)}
          title="Confirm Permanent Deletion"
          maxWidth="sm"
          zIndexClass="z-[130]"
        >
          <div className="text-left space-y-4">
            <div className="flex items-center gap-3 p-3 rounded-xl bg-red-950/40 border border-red-800/50 text-red-200">
              <ShieldAlert className="w-6 h-6 text-red-400 flex-shrink-0" />
              <div className="text-xs">
                <p className="font-bold text-white">Permanently Delete Consumer?</p>
                <p className="text-zinc-400 mt-0.5">
                  Are you sure you want to delete <strong className="text-white">{consumerToDelete.name}</strong> ({consumerToDelete.accountNumber})?
                </p>
              </div>
            </div>

            <p className="text-xs text-zinc-400">
              This will permanently wipe their account, active dues plans, and payment records from the system. This action cannot be undone.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setConsumerToDelete(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-semibold text-xs transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs transition-colors flex items-center gap-1.5"
              >
                {isDeleting ? 'Deleting...' : 'Yes, Permanently Delete'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* In-App Delete Plan Confirmation Modal */}
      {planToDelete && (
        <Modal
          isOpen={!!planToDelete}
          onClose={() => setPlanToDelete(null)}
          title="Confirm Delete EMI / Dues Plan"
          maxWidth="sm"
          zIndexClass="z-[130]"
        >
          <div className="text-left space-y-4">
            <div className="flex items-center gap-3 p-3 rounded-xl bg-red-950/40 border border-red-800/50 text-red-200">
              <ShieldAlert className="w-6 h-6 text-red-400 flex-shrink-0" />
              <div className="text-xs">
                <p className="font-bold text-white">Permanently Delete this EMI Plan?</p>
                <p className="text-zinc-400 mt-0.5">
                  Are you sure you want to remove <strong className="text-white">{planToDelete.plan.title}</strong> (Ref: {planToDelete.plan.referenceNumber}) for <strong className="text-white">{planToDelete.consumer.name}</strong>?
                </p>
              </div>
            </div>

            <p className="text-xs text-zinc-400">
              Outstanding balance of {formatCurrency(planToDelete.plan.outstandingAmount)} will be removed from the customer's total dues.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setPlanToDelete(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-semibold text-xs transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeletePlan}
                disabled={isDeletingPlan}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs transition-colors flex items-center gap-1.5"
              >
                {isDeletingPlan ? 'Deleting...' : 'Yes, Delete Plan'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* View Consumer Full Details Modal */}
      {viewingConsumer && (
        <Modal
          isOpen={!!viewingConsumer}
          onClose={() => setViewingConsumer(null)}
          title={`Consumer Profile: ${viewingConsumer.name}`}
          maxWidth="xl"
        >
          <div className="space-y-4 text-left">
            {/* Customer Login Credentials Card */}
            <div className="p-4 rounded-xl bg-gradient-to-r from-[#1A1A22] via-[#16161C] to-[#121215] border border-akr-gold/40 shadow-lg space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-akr-gold/20 text-akr-gold flex items-center justify-center">
                    <Key className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                      Customer App Login Credentials
                    </h4>
                    <p className="text-[10px] text-zinc-400">
                      Share these credentials with the customer to let them log into the app.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const c = viewingConsumer;
                    setViewingConsumer(null);
                    openEdit(c);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-akr-gold/15 hover:bg-akr-gold/25 border border-akr-gold/40 text-akr-gold text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                  title="Edit credentials or change password"
                >
                  <Edit className="w-3.5 h-3.5" />
                  <span>Edit Credentials</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-xs">
                {/* Customer ID */}
                <div className="bg-[#0E0E11] p-3 rounded-xl border border-zinc-800">
                  <span className="text-[10px] uppercase text-zinc-500 font-bold block">Customer ID / Account #</span>
                  <div className="flex items-center justify-between mt-1">
                    <span className="font-mono font-bold text-white text-sm">{viewingConsumer.accountNumber}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(viewingConsumer.accountNumber, 'drawer-id')}
                      className="text-zinc-400 hover:text-akr-gold p-1 transition-colors"
                      title="Copy Customer ID"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {copiedField === 'drawer-id' && <span className="text-[10px] text-emerald-400 font-medium">Copied to clipboard!</span>}
                </div>

                {/* Mobile */}
                <div className="bg-[#0E0E11] p-3 rounded-xl border border-zinc-800">
                  <span className="text-[10px] uppercase text-zinc-500 font-bold block">Login Mobile</span>
                  <div className="flex items-center justify-between mt-1">
                    <span className="font-mono font-bold text-white text-sm">{viewingConsumer.mobile}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(viewingConsumer.mobile, 'drawer-mob')}
                      className="text-zinc-400 hover:text-akr-gold p-1 transition-colors"
                      title="Copy Mobile"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {copiedField === 'drawer-mob' && <span className="text-[10px] text-emerald-400 font-medium">Copied to clipboard!</span>}
                </div>

                {/* Password with Eye toggle */}
                <div className="bg-[#0E0E11] p-3 rounded-xl border border-zinc-800">
                  <span className="text-[10px] uppercase text-zinc-500 font-bold block">Login Password</span>
                  <div className="flex items-center justify-between mt-1">
                    <span className="font-mono font-bold text-akr-gold text-sm tracking-wide">
                      {showDrawerPassword ? (viewingConsumer.passwordHash || 'Demo@123') : '••••••••'}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setShowDrawerPassword(!showDrawerPassword)}
                        className="text-zinc-400 hover:text-white p-1 transition-colors"
                        title={showDrawerPassword ? 'Hide Password' : 'Show Password'}
                      >
                        {showDrawerPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(viewingConsumer.passwordHash || 'Demo@123', 'drawer-pass')}
                        className="text-zinc-400 hover:text-akr-gold p-1 transition-colors"
                        title="Copy Password"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {copiedField === 'drawer-pass' && <span className="text-[10px] text-emerald-400 font-medium">Copied to clipboard!</span>}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-zinc-800 text-[11px] text-zinc-400">
                <span>
                  Login Email: <strong className="text-zinc-200">{viewingConsumer.email}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const text = `AKR Credit Capital Login Credentials\nCustomer ID: ${viewingConsumer.accountNumber}\nMobile: ${viewingConsumer.mobile}\nEmail: ${viewingConsumer.email}\nPassword: ${viewingConsumer.passwordHash || 'Demo@123'}`;
                    handleCopy(text, 'drawer-all');
                  }}
                  className="text-akr-gold hover:underline font-semibold flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedField === 'drawer-all' ? 'Copied Full Credentials!' : 'Copy All Login Details'}</span>
                </button>
              </div>
            </div>

            {/* Consumer Quick Stats & Borrowing Capacity Header */}
            {(() => {
              const limit = Number(viewingConsumer.creditLimit) || 50000;
              const dues = Number(viewingConsumer.totalOutstanding) || 0;
              const available = Math.max(0, limit - dues);
              const availPct = limit > 0 ? Math.round((available / limit) * 100) : 0;
              return (
                <div className="p-4 rounded-xl bg-akr-bg border border-zinc-800 space-y-3">
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5">
                    <div className="flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-akr-gold" />
                      <span className="text-xs font-bold text-white uppercase tracking-wider">Credit & Borrowing Capacity</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const c = viewingConsumer;
                        openQuickLimitModal(c);
                      }}
                      className="px-2.5 py-1 rounded bg-akr-gold/15 hover:bg-akr-gold/30 border border-akr-gold/40 text-akr-gold text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Upgrade Limit</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <span className="text-[10px] uppercase text-zinc-500 block">Approved Limit</span>
                      <span className="font-mono font-bold text-white text-sm">{formatCurrency(limit)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-zinc-500 block">Active Dues</span>
                      <span className="font-bold text-akr-gold text-sm">{formatCurrency(dues)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-emerald-400 font-bold block">Can Borrow</span>
                      <span className="font-mono font-extrabold text-emerald-400 text-sm">{formatCurrency(available)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-zinc-500 block">Status</span>
                      <StatusBadge status={viewingConsumer.status === 'inactive' ? 'Inactive' : viewingConsumer.dueStatus} size="sm" />
                    </div>
                  </div>

                  <div className="space-y-1 pt-1">
                    <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden flex">
                      <div className="h-full bg-amber-400" style={{ width: `${100 - availPct}%` }} />
                      <div className="h-full bg-emerald-500" style={{ width: `${availPct}%` }} />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-zinc-400">
                      <span>{100 - availPct}% credit utilized</span>
                      <span className="text-emerald-400 font-semibold">{availPct}% available to borrow</span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Dues Plans with Direct Add, Edit and Delete Buttons */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                  Active Dues Plans ({consumerDues.length})
                </h4>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLedgerConsumer(viewingConsumer)}
                    className="px-3 py-1.5 rounded-lg bg-[#1E1B13] border border-akr-gold/40 text-akr-gold hover:bg-akr-gold hover:text-black font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Open Full Ledger</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddDues(viewingConsumer)}
                    className="px-3 py-1.5 rounded-lg bg-akr-gold text-black font-bold text-xs flex items-center gap-1 hover:bg-akr-gold-light transition-all shadow-md active:scale-95"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ Add New EMI / Dues Plan</span>
                  </button>
                </div>
              </div>

              {consumerDues.length > 0 ? (
                <div className="space-y-2.5">
                  {consumerDues.map((p) => (
                    <div
                      key={p.id}
                      className="p-3.5 rounded-xl bg-zinc-900/90 border border-zinc-800 text-xs flex flex-col gap-3 hover:border-zinc-700 transition-colors"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h5 className="font-bold text-white text-sm">{p.title}</h5>
                            <StatusBadge status={p.status === 'active' ? 'Active' : 'Closed'} size="sm" />
                          </div>
                          <p className="text-[11px] text-zinc-400 font-mono break-words">
                            Ref: <span className="text-zinc-200">{p.referenceNumber}</span> • Next Due:{' '}
                            <span className="text-akr-gold">{p.nextEmiDate ? formatDisplayDate(p.nextEmiDate) : 'N/A'}</span>
                          </p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-zinc-400">
                            <span>Principal: <strong className="text-zinc-200">{formatCurrency(p.principal)}</strong></span>
                            <span>Interest: <strong className="text-zinc-200">{formatCurrency(p.interest)}</strong></span>
                            <span>Fee: <strong className="text-zinc-200">{formatCurrency(p.processingFee)}</strong></span>
                            <span>Schedule: <strong className="text-zinc-200">{p.totalEmis - p.remainingEmis}/{p.totalEmis} EMIs</strong> ({p.tenureMonths || p.totalEmis} Mo)</span>
                          </div>
                        </div>

                        <div className="text-left sm:text-right shrink-0 flex sm:flex-col items-baseline sm:items-end justify-between gap-2 pt-1 sm:pt-0">
                          <span className="font-bold text-base sm:text-sm text-akr-gold block">{formatCurrency(p.outstandingAmount)}</span>
                          <div className="text-[10px] text-zinc-400">
                            EMI: <span className="text-white font-semibold">{formatCurrency(p.emiAmount)}/wk</span>
                          </div>
                        </div>
                      </div>

                      {/* Clean non-wrapping Action Bar for Desktop & Mobile */}
                      <div className="flex flex-wrap items-center justify-end gap-2 pt-2.5 border-t border-zinc-800/80">
                        {p.status === 'active' && p.outstandingAmount > 0 && (
                          <button
                            type="button"
                            onClick={() => setMarkPaidTarget({ consumerId: viewingConsumer.id, planId: p.id })}
                            className="whitespace-nowrap px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 hover:text-black text-emerald-300 border border-emerald-500/40 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                            title="Mark payment as done for this plan"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Mark Paid</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditDues(p, viewingConsumer)}
                          className="whitespace-nowrap px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-akr-gold border border-zinc-700 font-semibold text-xs flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                          title="Edit this EMI plan"
                        >
                          <Edit className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPlanToDelete({ plan: p, consumer: viewingConsumer })}
                          className="whitespace-nowrap px-2.5 py-1.5 rounded-lg bg-zinc-800/80 hover:bg-red-950/60 border border-zinc-700/80 hover:border-red-800/60 text-zinc-400 hover:text-red-400 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                          title="Delete this EMI plan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="sm:hidden">Delete</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 rounded-xl bg-zinc-900/60 border border-dashed border-zinc-800 text-center">
                  <p className="text-xs text-zinc-400 mb-2">No active plans assigned yet to this consumer.</p>
                  <button
                    type="button"
                    onClick={() => openAddDues(viewingConsumer)}
                    className="inline-flex items-center gap-1 text-xs text-akr-gold font-bold hover:underline"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Assign First EMI Plan</span>
                  </button>
                </div>
              )}
            </div>

            {/* Payment History */}
            <div>
              <h4 className="text-xs font-bold text-white uppercase tracking-wider mb-2">
                Recent Payments ({consumerPayments.length})
              </h4>
              {consumerPayments.length > 0 ? (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {consumerPayments.map((p) => (
                    <div key={p.id} className="p-2.5 rounded-lg bg-akr-bg border border-zinc-800 text-xs flex justify-between items-center">
                      <div>
                        <span className="font-mono text-zinc-300">{p.transactionRef}</span>
                        <p className="text-[10px] text-zinc-500">{formatDisplayDate(p.createdAt, true)} • {p.mode}</p>
                      </div>
                      <span className="font-bold text-emerald-400">{formatCurrency(p.amount)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-zinc-500">No payment records found.</p>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Quick Credit Limit Upgrade Modal */}
      <Modal
        isOpen={!!quickLimitConsumer}
        onClose={() => setQuickLimitConsumer(null)}
        title={quickLimitConsumer ? `Upgrade Credit Limit for ${quickLimitConsumer.name}` : 'Upgrade Credit Limit'}
        zIndexClass="z-[120]"
      >
        {quickLimitConsumer && (
          <div className="space-y-4 text-left">
            <div className="p-3.5 rounded-xl bg-[#18181D] border border-zinc-800 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Current Credit Limit:</span>
                <span className="font-bold text-white font-mono">{formatCurrency(quickLimitConsumer.creditLimit || 50000)}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Active Outstanding Dues:</span>
                <span className="font-bold text-akr-gold font-mono">{formatCurrency(quickLimitConsumer.totalOutstanding || 0)}</span>
              </div>
              <div className="flex items-center justify-between text-xs pt-2 border-t border-zinc-800">
                <span className="text-emerald-400 font-semibold">Current Available to Borrow:</span>
                <span className="font-extrabold text-emerald-400 font-mono">
                  {formatCurrency(Math.max(0, (quickLimitConsumer.creditLimit || 50000) - (quickLimitConsumer.totalOutstanding || 0)))}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-zinc-400 uppercase">
                New Approved Credit Limit (₹) *
              </label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={quickLimitInput}
                onChange={(e) => setQuickLimitInput(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="Enter new credit limit in ₹"
                className="w-full bg-[#18181B] border border-zinc-700 text-white rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-akr-gold font-mono font-bold"
              />

              {/* Quick Preset Buttons */}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[50000, 75000, 100000, 150000, 200000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setQuickLimitInput(String(amt))}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-all ${
                      Number(quickLimitInput) === amt
                        ? 'bg-akr-gold text-black border border-akr-gold'
                        : 'bg-zinc-800/90 text-zinc-300 hover:text-white hover:bg-zinc-700 border border-zinc-700'
                    }`}
                  >
                    ₹{amt.toLocaleString('en-IN')}
                  </button>
                ))}
                {[10000, 25000, 50000].map((inc) => (
                  <button
                    key={`+${inc}`}
                    type="button"
                    onClick={() => {
                      const base = Number(quickLimitInput) || quickLimitConsumer.creditLimit || 50000;
                      setQuickLimitInput(String(base + inc));
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-akr-gold/15 text-akr-gold hover:bg-akr-gold/30 border border-akr-gold/40 transition-all cursor-pointer"
                  >
                    +₹{inc.toLocaleString('en-IN')}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 space-y-1">
              <div className="flex items-center justify-between">
                <span>New Available to Borrow:</span>
                <span className="font-bold text-emerald-400 font-mono">
                  {formatCurrency(Math.max(0, (Number(quickLimitInput) || 0) - (quickLimitConsumer.totalOutstanding || 0)))}
                </span>
              </div>
              <p className="text-[10px] text-zinc-500">
                This customer will immediately be eligible to finance purchases up to this balance.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <OutlineGoldButton
                type="button"
                onClick={() => setQuickLimitConsumer(null)}
                disabled={isSavingQuickLimit}
              >
                Cancel
              </OutlineGoldButton>
              <GoldButton
                type="button"
                onClick={handleSaveQuickLimit}
                isLoading={isSavingQuickLimit}
              >
                Save & Update Limit
              </GoldButton>
            </div>
          </div>
        )}
      </Modal>

      {/* Full Customer EMI & Payment Ledger Modal (Per-EMI + Day-Wise Filter) */}
      <ConsumerLedgerModal
        isOpen={!!ledgerConsumer}
        onClose={() => setLedgerConsumer(null)}
        consumer={ledgerConsumer}
        onMarkPaid={(consumerId, planId) => setMarkPaidTarget({ consumerId, planId })}
        zIndexClass="z-[110]"
      />

      {/* Searchable Mark Payment Done Modal (with Confirmation) */}
      <MarkPaymentModal
        isOpen={!!markPaidTarget}
        onClose={() => setMarkPaidTarget(null)}
        consumers={consumers}
        initialConsumerId={markPaidTarget?.consumerId || ''}
        initialPlanId={markPaidTarget?.planId || ''}
        onSuccess={(msg) => {
          setSuccessToast(msg);
          setTimeout(() => setSuccessToast(null), 5000);
          loadData();
          if (viewingConsumer) openView(viewingConsumer);
        }}
      />
    </div>
  );
};
