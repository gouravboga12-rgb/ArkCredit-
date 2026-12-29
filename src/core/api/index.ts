/**
 * Typed REST API Client for AKR Credit Capital
 * 100% Framework-free (pure fetch & TypeScript).
 * Portable to React Native by pointing baseURL and swapping token retrieval.
 */

import {
  Consumer,
  ConsumerSession,
  AdminSession,
  DuesPlan,
  Payment,
  PaymentResult,
  CardType,
  AppNotification,
  ActivityLog,
  PlanType,
  PaymentMode,
  DueStatus,
  CardRequest,
  CardRequestStatus,
  CibilReport,
  GoogleCheckResponse,
  RegisteredUser,
  SuspendedUserRecord,
  ConsumerLedgerData,
} from '../types';

export class ApiClientError extends Error {
  status: number;
  data: any;

  constructor(status: number, message: string, data?: any) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.data = data;
  }
}

const API_BASE = (import.meta as any).env?.VITE_API_BASE_URL || '/api';

function getConsumerToken(): string | null {
  try {
    const raw = localStorage.getItem('akr_consumer_session');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ConsumerSession;
    return parsed.token || null;
  } catch {
    return null;
  }
}

function getAdminToken(): string | null {
  try {
    const raw = localStorage.getItem('akr_admin_session');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AdminSession;
    return parsed.token || null;
  } catch {
    return null;
  }
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
  tokenType: 'consumer' | 'admin' | 'none' = 'none'
): Promise<T> {
  const url = `${API_BASE}${endpoint}`;
  const headers = new Headers(options.headers || {});

  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (tokenType === 'consumer') {
    const token = getConsumerToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
  } else if (tokenType === 'admin') {
    const token = getAdminToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const isJson = response.headers.get('content-type')?.includes('application/json');
  if (!isJson) {
    throw new ApiClientError(503, 'Expected JSON response but received non-JSON payload. Service worker may be activating.');
  }

  const data = await response.json();

  if (!response.ok) {
    const errorMessage =
      (data && typeof data === 'object' && (data.error || data.message)) ||
      `Request failed with status ${response.status}`;
    throw new ApiClientError(response.status, errorMessage, data);
  }

  return data as T;
}

// ==========================================
// CONSUMER API CLIENT
// ==========================================
export const consumerApi = {
  // Auth
  login: (identifier: string, password: string) =>
    request<ConsumerSession>('/consumer/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }),

  loginWithGoogle: (payload?: { credential?: string; accessToken?: string }) =>
    request<ConsumerSession>('/consumer/auth/google/login', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),

  checkGoogleAccount: (payload: { credential?: string; accessToken?: string }) =>
    request<GoogleCheckResponse>('/consumer/auth/google/check', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  registerWithGoogle: (payload: {
    credential?: string;
    accessToken?: string;
    fullName: string;
    mobile: string;
    email: string;
    password: string;
    address?: string;
  }) =>
    request<ConsumerSession>('/consumer/auth/google/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  signUp: (payload: {
    fullName: string;
    mobile: string;
    email: string;
    password: string;
    address?: string;
    otp?: string;
  }) =>
    request<ConsumerSession>('/consumer/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  sendSignUpOtp: (payload: { fullName: string; mobile: string; email: string }) =>
    request<{ success: boolean; message: string; expiresInMinutes?: number }>(
      '/consumer/auth/signup/send-otp',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  verifySignUpAndCreate: (payload: {
    fullName: string;
    mobile: string;
    email: string;
    password: string;
    address?: string;
    otp: string;
  }) =>
    request<ConsumerSession>('/consumer/auth/signup/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  forgotPassword: (identifier: string) =>
    request<{ message: string; emailMasked?: string; email?: string }>(
      '/consumer/auth/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify({ identifier }),
      }
    ),

  verifyOtp: (otp: string, identifier?: string, purpose: string = 'forgot_password') =>
    request<{ valid: boolean; message?: string }>('/consumer/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ otp, identifier, purpose }),
    }),

  resetPassword: (identifier: string, newPassword: string, otp?: string) =>
    request<{ success: boolean; message: string }>('/consumer/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ identifier, newPassword, otp }),
    }),

  // Profile
  getProfile: () => request<Consumer>('/consumer/profile', {}, 'consumer'),

  updateProfile: (updates: Partial<Consumer>) =>
    request<Consumer>('/consumer/profile', {
      method: 'PUT',
      body: JSON.stringify(updates),
    }, 'consumer'),

  // Dues & EMIs
  getDues: () =>
    request<{
      creditLimit?: number;
      ltvLimitPercent?: number;
      itvLimitPercent?: number;
      usableCreditLimit?: number;
      availableCredit?: number;
      totalOutstanding: number;
      nextEmiAmount: number;
      nextEmiDate: string;
      isDueSoon: boolean;
      dueStatus: DueStatus;
      plans: DuesPlan[];
      allPlans: DuesPlan[];
    }>('/consumer/dues', {}, 'consumer'),

  // Payments & Razorpay
  createRazorpayOrder: (payload: {
    planId: string | 'all';
    amount: number;
  }) =>
    request<{
      orderId: string;
      amount: number;
      currency: string;
      keyId: string;
      planTitle?: string;
    }>('/consumer/razorpay/create-order', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, 'consumer'),

  verifyRazorpayPayment: (payload: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
    planId: string | 'all';
    amount: number;
    mode?: string;
  }) =>
    request<{
      success: boolean;
      paymentId: string;
      transactionRef: string;
      amount: number;
      paidAt: string;
      message: string;
    }>('/consumer/razorpay/verify-payment', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, 'consumer'),

  initiatePayment: (payload: {
    planId: string | 'all';
    amount: number;
    mode: PaymentMode;
    simulateFailure?: boolean;
  }) =>
    request<PaymentResult>('/consumer/payments/initiate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, 'consumer'),

  getPaymentHistory: () =>
    request<Payment[]>('/consumer/payments', {}, 'consumer'),

  getPaymentReceipt: (paymentId: string) =>
    request<Payment>(`/consumer/payments/${paymentId}`, {}, 'consumer'),

  // Cards
  getCards: () => request<CardType[]>('/consumer/cards', {}, 'consumer'),

  getMyCardRequests: () =>
    request<CardRequest[]>('/consumer/cards/my-requests', {}, 'consumer'),

  submitCardRequest: (data: Omit<CardRequest, 'id' | 'referenceNumber' | 'status' | 'createdAt' | 'updatedAt'>) =>
    request<CardRequest>('/consumer/cards/apply', {
      method: 'POST',
      body: JSON.stringify(data),
    }, 'consumer'),

  uploadProfileImage: async (file: File): Promise<string> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', 'avatars');
    const data = await request<{ success: boolean; url: string }>('/upload', {
      method: 'POST',
      body: formData,
    }, 'consumer');
    return data.url;
  },

  // Notifications
  getNotifications: () =>
    request<AppNotification[]>('/consumer/notifications', {}, 'consumer'),

  markNotificationRead: (id: string) =>
    request<{ success: boolean }>(`/consumer/notifications/${id}/read`, {
      method: 'PUT',
    }, 'consumer'),

  markAllNotificationsRead: () =>
    request<{ success: boolean }>('/consumer/notifications/read-all', {
      method: 'PUT',
    }, 'consumer'),

  deleteNotification: (id: string) =>
    request<{ success: boolean; id?: string }>(`/consumer/notifications/${id}`, {
      method: 'DELETE',
    }, 'consumer'),

  clearAllNotifications: () =>
    request<{ success: boolean; deletedCount?: number }>('/consumer/notifications/clear-all', {
      method: 'DELETE',
    }, 'consumer'),
};

// ==========================================
// ADMIN API CLIENT
// ==========================================
export const adminApi = {
  login: (email: string, password: string) =>
    request<AdminSession>('/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  getDashboard: () =>
    request<{
      totalConsumers: number;
      activeConsumers: number;
      totalOutstanding: number;
      totalCollected: number;
      upcomingPlansCount: number;
    }>('/admin/dashboard', {}, 'admin'),

  getConsumers: () =>
    request<Array<Consumer & {
      activePlansCount: number;
      totalOutstanding: number;
      nextEmiAmount: number;
      nextEmiDate: string;
      dueStatus: DueStatus;
    }>>('/admin/consumers', {}, 'admin'),

  createConsumer: (data: Omit<Consumer, 'id' | 'createdAt'>) =>
    request<Consumer>('/admin/consumers', {
      method: 'POST',
      body: JSON.stringify(data),
    }, 'admin'),

  updateConsumer: (id: string, updates: Partial<Consumer>) =>
    request<Consumer>(`/admin/consumers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    }, 'admin'),

  deleteConsumer: (id: string) =>
    request<{ success: boolean }>(`/admin/consumers/${id}`, {
      method: 'DELETE',
    }, 'admin'),

  getConsumerDues: (consumerId: string) =>
    request<DuesPlan[]>(`/admin/consumers/${consumerId}/dues`, {}, 'admin'),

  getDuesPlans: () => request<DuesPlan[]>('/admin/plans', {}, 'admin'),

  createDuesPlan: (data: any) =>
    request<DuesPlan>('/admin/dues', {
      method: 'POST',
      body: JSON.stringify(data),
    }, 'admin'),

  updateDuesPlan: (id: string, updates: Partial<DuesPlan>) =>
    request<DuesPlan>(`/admin/dues/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    }, 'admin'),

  deleteDuesPlan: (id: string) =>
    request<{ success: boolean }>(`/admin/dues/${id}`, {
      method: 'DELETE',
    }, 'admin'),

  setPlanOverdueFee: (
    id: string,
    data: { overdueAmount: number; missedWeeks?: number; missedMonths?: number; remarks?: string }
  ) =>
    request<DuesPlan>(`/admin/dues/${id}/overdue`, {
      method: 'POST',
      body: JSON.stringify(data),
    }, 'admin'),

  sendOverdueAlert: (
    planId: string,
    data: { title: string; message: string }
  ) =>
    request<{ success: boolean; notification: AppNotification }>(
      `/admin/plans/${planId}/send-overdue-alert`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      },
      'admin'
    ),

  bulkUploadDues: (rows: any[]) =>
    request<{ successCount: number; errors: string[] }>('/admin/dues/bulk', {
      method: 'POST',
      body: JSON.stringify({ rows }),
    }, 'admin'),

  getPlanTypes: () => request<PlanType[]>('/admin/plan-types', {}, 'admin'),

  createPlanType: (data: Omit<PlanType, 'id'>) =>
    request<PlanType>('/admin/plan-types', {
      method: 'POST',
      body: JSON.stringify(data),
    }, 'admin'),

  updatePlanType: (id: string, updates: Partial<PlanType>) =>
    request<PlanType>(`/admin/plan-types/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    }, 'admin'),

  deletePlanType: (id: string) =>
    request<{ success: boolean; message?: string }>(`/admin/plan-types/${id}`, {
      method: 'DELETE',
    }, 'admin'),

  getPayments: () =>
    request<Array<Payment & {
      consumerName: string;
      consumerAccount: string;
      planTitle: string;
      planTypeName: string;
    }>>('/admin/payments', {}, 'admin'),

  getConsumerLedger: (consumerId: string) =>
    request<ConsumerLedgerData>(`/admin/consumers/${consumerId}/ledger`, {}, 'admin'),

  recordOfflinePayment: (data: {
    consumerId: string;
    planId: string;
    amount: number;
    mode: PaymentMode;
    reference: string;
    date: string;
    installmentDescription?: string;
    adminName?: string;
  }) =>
    request<PaymentResult>('/admin/payments/offline', {
      method: 'POST',
      body: JSON.stringify(data),
    }, 'admin'),

  getCards: () => request<CardType[]>('/admin/cards', {}, 'admin'),

  createCard: (data: Omit<CardType, 'id'>) =>
    request<CardType>('/admin/cards', {
      method: 'POST',
      body: JSON.stringify(data),
    }, 'admin'),

  updateCard: (id: string, updates: Partial<CardType>) =>
    request<CardType>(`/admin/cards/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    }, 'admin'),

  deleteCard: (id: string) =>
    request<{ success: boolean }>(`/admin/cards/${id}`, {
      method: 'DELETE',
    }, 'admin'),

  getNotifications: () =>
    request<AppNotification[]>('/admin/notifications', {}, 'admin'),

  createNotification: (data: {
    consumerId?: string;
    title: string;
    message: string;
    type: string;
  }) =>
    request<AppNotification>('/admin/notifications', {
      method: 'POST',
      body: JSON.stringify(data),
    }, 'admin'),

  getActivityLogs: () =>
    request<ActivityLog[]>('/admin/activity-log', {}, 'admin'),

  // Card Requests (Applications submitted via Inquire Now)
  getCardRequests: () =>
    request<CardRequest[]>('/admin/card-requests', {}, 'admin'),

  updateCardRequestStatus: (
    id: string,
    data: { status: CardRequestStatus; remarks?: string; creditLimit?: number; ltvLimitPercent?: number; itvLimitPercent?: number }
  ) =>
    request<CardRequest>(`/admin/card-requests/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }, 'admin'),

  updateCardRequestCreditLimit: (
    id: string,
    data: { creditLimit?: number; ltvLimitPercent?: number; itvLimitPercent?: number; remarks?: string }
  ) =>
    request<{ success: boolean; cardRequest: CardRequest; creditLimit: number; ltvLimitPercent: number; itvLimitPercent?: number }>(
      `/admin/card-requests/${id}/credit-limit`,
      {
        method: 'PUT',
        body: JSON.stringify(data),
      },
      'admin'
    ),

  generateCardRequestCibil: (id: string) =>
    request<{
      success: boolean;
      noRecord?: boolean;
      message?: string;
      cardRequest: CardRequest;
      cibilReport?: CibilReport;
    }>(
      `/admin/card-requests/${id}/generate-cibil`,
      {
        method: 'POST',
        body: JSON.stringify({ bureau: 'crif' }),
      },
      'admin'
    ),

  // Registered Users Directory & Card Invitations
  getRegisteredUsers: () => request<RegisteredUser[]>('/admin/users', {}, 'admin'),

  sendCardInvite: (consumerId: string, customMessage?: string) =>
    request<{ success: boolean; message: string; notification: AppNotification }>(
      `/admin/users/${consumerId}/send-card-invite`,
      {
        method: 'POST',
        body: JSON.stringify({ customMessage }),
      },
      'admin'
    ),

  // Suspended Users Management
  getSuspendedUsers: () => request<SuspendedUserRecord[]>('/admin/suspended-users', {}, 'admin'),

  reactivateSuspendedUser: (
    id: string,
    data: {
      fullName?: string;
      phone?: string;
      email?: string;
      address?: string;
      dateOfBirth?: string;
      panNumber?: string;
      aadharNumber?: string;
      creditLimit: number;
      ltvLimitPercent: number;
      remarks?: string;
      adminName?: string;
    }
  ) =>
    request<{
      success: boolean;
      message?: string;
      consumer?: Consumer;
      cardRequest?: CardRequest;
    }>(
      `/admin/suspended-users/${id}/reactivate`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      },
      'admin'
    ),
};
