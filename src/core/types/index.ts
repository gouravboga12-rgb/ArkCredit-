/**
 * Pure domain types for AKR Credit Capital
 * Framework-free: Can be reused in React Native with zero modifications.
 */

export type UserType = 'consumer' | 'admin';
export type AdminRole = 'super_admin' | 'staff';

export type PlanCategory = 
  | 'PRODUCT_PURCHASE'
  | 'SAREE_EMI'
  | 'RETAIL_PURCHASE'
  | 'CUSTOM_STORE'
  | 'LOAN_EMI' 
  | 'CARD_EMI' 
  | 'CARD_BILL' 
  | 'OTHER';
export type PlanStatus = 'active' | 'closed';

export type PaymentMode = 
  | 'UPI' 
  | 'CARD' 
  | 'NETBANKING' 
  | 'CASH' 
  | 'CHEQUE' 
  | 'BANK_TRANSFER';

export type PaymentStatus = 'success' | 'failed' | 'pending';
export type PaymentSource = 'online' | 'offline';

export type DueStatus = 'Due Soon' | 'Overdue' | 'Clear' | 'Inactive';

export interface Consumer {
  id: string;
  name: string;
  mobile: string;
  email: string;
  address: string;
  accountNumber: string;
  googleId?: string;
  avatarUrl?: string;
  status: 'active' | 'inactive' | 'blocked' | 'pending';
  passwordHash: string; // mock
  createdAt: string;
  cardApproved?: boolean; // Only approved users appear in admin consumers page
  creditLimit?: number; // Credit limit assigned by admin e.g. 50000
  ltvLimitPercent?: number; // Admin-controlled purchase percentage (1-100), e.g. 50
  itvLimitPercent?: number; // Legacy alias
  usableCreditLimit?: number; // Computed usable LTV purchase cap: creditLimit * ltvLimitPercent / 100
  cardStatus?: 'not_applied' | 'pending' | 'approved' | 'rejected' | 'suspended';
  cardNumber?: string; // Formatted masked card number e.g. '5123 •••• •••• 8842'
  totalOutstanding?: number; // Computed active dues
  availableCredit?: number; // Computed borrowing capacity: creditLimit - totalOutstanding
  activePlansCount?: number;
  nextEmiAmount?: number;
  nextEmiDate?: string;
  notificationPreferences?: {
    pushEnabled: boolean;
    smsEnabled: boolean;
    emailEnabled: boolean;
    emiReminders: boolean;
    promotionalOffers: boolean;
  };
}

export interface GoogleProfileInfo {
  googleId: string;
  email: string;
  name: string;
  avatarUrl?: string;
  emailVerified?: boolean;
}

export interface GoogleCheckResponse {
  isNewUser: boolean;
  exists: boolean;
  message?: string;
  googleProfile: GoogleProfileInfo;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  createdAt: string;
}

export interface PlanType {
  id: string;
  name: string;
  category: PlanCategory;
  icon: string; // Lucide icon identifier e.g. 'landmark', 'credit-card', 'receipt', 'wallet', 'shopping-bag'
  enabled: boolean;
}

export interface DuesPlan {
  id: string;
  consumerId: string;
  planTypeId: string;
  title: string;
  referenceNumber: string;
  status: PlanStatus;
  outstandingAmount: number;
  totalPaymentDue: number; // total product purchase amount
  principal: number;
  interest: number; // 0 for on-time weekly EMIs
  processingFee: number;
  emiAmount: number; // Weekly EMI amount
  firstEmiDate?: string; // Scheduled date of first installment
  startDate?: string; // Plan start date
  nextEmiDate: string; // ISO date 'YYYY-MM-DD'
  totalEmis: number; // Total number of weekly EMIs
  remainingEmis: number; // Remaining weekly EMIs
  tenureWeeks?: number; // Tenure in weeks (e.g. 6, 10, 12)
  tenureMonths?: number; // Deprecated, kept for backward compatibility
  frequency?: 'weekly' | 'monthly'; // 'weekly' by default
  productName?: string; // e.g. "Kanchipuram Silk Bridal Saree"
  linkedCardTypeId?: string;
  overdueAmount?: number; // Manual late fee / overdue charge entered by Admin
  partialEmiPaid?: number; // Partial payment already credited toward current installment cycle
  missedWeeks?: number; // Count of missed weekly EMIs (1, 2, etc.)
  missedMonths?: number; // Deprecated, kept for backward compatibility
  overdueRemarks?: string; // Admin note for overdue fee
  overdueAssignedAt?: string; // Timestamp when overdue fee was assigned
  daysOverdue?: number; // Calendar days past nextEmiDate
  isOverdue?: boolean; // Whether the plan is currently overdue
  overdueEmiTotal?: number; // Total accumulated missed EMIs (emiAmount * missedWeeks)
  mandatoryOverdueAmount?: number; // Total minimum mandatory overdue payable (overdueEmiTotal + overdueAmount)
  createdAt: string;
  updatedAt: string;
}

export interface Payment {
  id: string;
  transactionRef: string;
  consumerId: string;
  planId: string;
  planTypeId: string;
  amount: number;
  lateFeePaid?: number;
  mode: PaymentMode;
  status: PaymentStatus;
  reference: string; // UTR or receipt number
  source: PaymentSource;
  recordedBy?: string; // Customer name (Online) or Admin name (Offline)
  createdAt: string; // ISO timestamp
  consumerName?: string;
  consumerAccountNumber?: string;
  planTitle?: string;
  planReference?: string;
  productName?: string;
  installmentDescription?: string;
  planRemainingEmis?: number;
  planTotalEmis?: number;
  planOutstandingAmount?: number;
}

export interface CardType {
  id: string;
  name: string;
  imageUrl: string;
  features: string[];
  benefits: string[];
  charges: {
    joiningFee: number;
    annualFee: number;
    interestRate: string; // e.g. "3.5% p.m."
  };
  enabled: boolean;
}

export interface AppNotification {
  id: string;
  consumerId: string | null; // null for broadcast to all consumers
  title: string;
  message: string;
  type: 'emi_reminder' | 'payment_confirmation' | 'balance_update' | 'card_invite' | 'general';
  read: boolean;
  createdAt: string;
}

export interface RegisteredUser extends Consumer {
  hasApplied?: boolean;
  inviteSent?: boolean;
  inviteSentAt?: string;
  cardRequestId?: string;
}

export interface ActivityLog {
  id: string;
  adminUser: string;
  action: string;
  consumerId: string;
  consumerName?: string;
  oldValue: string;
  newValue: string;
  createdAt: string;
}

export interface ConsumerSession {
  userType: 'consumer';
  token: string;
  consumer: Consumer;
}

export interface AdminSession {
  userType: 'admin';
  role: AdminRole;
  token: string;
  admin: AdminUser;
}

export interface PaymentAllocation {
  planId: string;
  planTitle: string;
  allocatedAmount: number;
  remainingBalanceAfter: number;
}

export interface PaymentResult {
  success: boolean;
  status: PaymentStatus;
  transactionRef: string;
  amount: number;
  lateFeePaid?: number;
  mode: PaymentMode;
  date: string;
  receiptNumber: string;
  message?: string;
  payments: Payment[];
}

export type CardRequestStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface CibilTradeline {
  id: string;
  creditorName: string;
  accountType: string;
  accountNumber: string;
  status: string;
  sanctionedAmount: number;
  currentBalance: number;
  emiAmount: number;
  amountPastDue: number;
  interestRate?: string;
  dateOpened?: string;
  dateReported?: string;
  paymentHistory?: Array<{ date: string; status: string }>;
}

export interface CibilInquiry {
  id: string;
  lenderName: string;
  amount: number;
  inquiryDate?: string;
  controlNumber?: string;
}

export interface CibilReport {
  provider: string;
  mode: 'test' | 'live';
  referenceNumber: string;
  requestId?: string;
  txnId?: string;
  score: number;
  scoreBand: string;
  scoreName?: string;
  populationRank?: string;
  borrowerName?: string;
  pan?: string;
  mobile?: string;
  fetchedAt: string;
  summary: {
    onTimePaymentHistory?: string;
    creditCardUtilization?: string;
    creditMix?: string;
    oldestAccountMonths?: string;
    totalInquiries?: number;
    activeAccountsCount?: number;
    totalAccountsCount?: number;
    overdueAccountsCount?: number;
    totalCurrentBalance?: number;
    totalOverdueAmount?: number;
  };
  scoreFactors: string[];
  tradelines: CibilTradeline[];
  inquiries: CibilInquiry[];
  rawResponse?: unknown;
}

export interface CardRequest {
  id: string;
  referenceNumber: string;
  consumerId?: string;
  cardTypeId: string;
  cardTypeName: string;
  fullName: string;
  dateOfBirth?: string;
  profileImage?: string;
  phone: string;
  email?: string;
  address: string;
  panNumber: string;
  aadharNumber: string;
  panDocName?: string;
  panDocData?: string; // base64 preview or placeholder
  monthlyIncome?: number;
  phoneOtpVerified?: boolean;
  phoneOtpVerifiedAt?: string;
  customerConsent?: string;
  cibilBureau?: 'crif' | 'transunion';
  cibilScore?: number;
  cibilScoreBand?: string;
  cibilMode?: 'test' | 'live';
  cibilStatus?: 'pending' | 'verified' | 'no_record' | 'error';
  cibilErrorMessage?: string;
  cibilReferenceNumber?: string;
  cibilReport?: CibilReport;
  status: CardRequestStatus;
  adminRemarks?: string;
  creditLimitApproved?: number;
  ltvLimitPercent?: number;
  itvLimitPercent?: number;
  consumerOutstanding?: number;
  activePlansCount?: number;
  matchedConsumerName?: string;
  matchedConsumerAccountNumber?: string;
  createdAt: string; // ISO string
  updatedAt: string;
}

export interface SuspendedUserRecord {
  id: string;
  consumerId?: string;
  cardRequestId?: string;
  referenceNumber?: string;
  accountNumber?: string;
  fullName: string;
  phone: string;
  email?: string;
  address?: string;
  dateOfBirth?: string;
  panNumber?: string;
  aadharNumber?: string;
  panDocName?: string;
  panDocData?: string;
  profileImage?: string;
  cibilScore?: number;
  cibilScoreBand?: string;
  cibilBureau?: 'crif' | 'transunion';
  status: 'active' | 'inactive' | 'blocked' | 'pending';
  cardStatus: string;
  creditLimit: number;
  ltvLimitPercent: number;
  usableCreditLimit: number;
  totalOutstanding: number;
  totalOverdueAmount?: number;
  activePlansCount: number;
  overduePlansCount: number;
  plans: DuesPlan[];
  adminRemarks?: string;
  suspendedAt?: string;
  createdAt: string;
}

export interface ConsumerLedgerData {
  consumer: Consumer;
  plans: DuesPlan[];
  payments: Payment[];
}
