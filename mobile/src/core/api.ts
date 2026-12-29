import { API_BASE_URL } from './config';
import {
  AppNotification,
  CardRequest,
  CardType,
  Consumer,
  ConsumerSession,
  DueStatus,
  DuesPlan,
  GoogleCheckResponse,
  Payment,
  PaymentMode,
  PaymentResult,
} from './shared';
import { useMobileStore } from './store';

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

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
  authenticated = false
): Promise<T> {
  const url = `${API_BASE_URL}${endpoint}`;
  const headers = new Headers(options.headers || {});

  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (authenticated) {
    const token = useMobileStore.getState().consumerSession?.token;
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    const errorMessage =
      (data && typeof data === 'object' && (data.error || data.message)) ||
      (typeof data === 'string' && data.slice(0, 120)) ||
      `Request failed with status ${response.status}`;
    throw new ApiClientError(response.status, errorMessage, data);
  }

  return data as T;
}

export const mobileApi = {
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

  // Profile & Push Token
  getProfile: () => request<Consumer>('/consumer/profile', {}, true),

  updateProfile: (updates: Partial<Consumer>) =>
    request<Consumer>(
      '/consumer/profile',
      {
        method: 'PUT',
        body: JSON.stringify(updates),
      },
      true
    ),

  registerPushToken: (expoPushToken: string, platform = 'android') =>
    request<{ success: boolean }>(
      '/consumer/push-token',
      {
        method: 'POST',
        body: JSON.stringify({ expoPushToken, platform }),
      },
      true
    ),

  unregisterPushToken: (expoPushToken: string) =>
    request<{ success: boolean }>(
      '/consumer/push-token',
      {
        method: 'DELETE',
        body: JSON.stringify({ expoPushToken }),
      },
      true
    ),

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
    }>('/consumer/dues', {}, true),

  // Payments & Razorpay
  createRazorpayOrder: (payload: { planId: string | 'all'; amount: number }) =>
    request<{
      orderId: string;
      amount: number;
      currency: string;
      keyId: string;
      planTitle?: string;
    }>(
      '/consumer/razorpay/create-order',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true
    ),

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
    }>(
      '/consumer/razorpay/verify-payment',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true
    ),

  initiatePayment: (payload: {
    planId: string | 'all';
    amount: number;
    mode: PaymentMode;
    simulateFailure?: boolean;
  }) =>
    request<PaymentResult>(
      '/consumer/payments/initiate',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true
    ),

  getPaymentHistory: () => request<Payment[]>('/consumer/payments', {}, true),

  getPaymentReceipt: (paymentId: string) =>
    request<Payment>(`/consumer/payments/${encodeURIComponent(paymentId)}`, {}, true),

  // Cards & KYC
  getCards: () => request<CardType[]>('/consumer/cards', {}, true),

  getMyCardRequests: () => request<CardRequest[]>('/consumer/cards/my-requests', {}, true),

  submitCardRequest: (
    data: Omit<CardRequest, 'id' | 'referenceNumber' | 'status' | 'createdAt' | 'updatedAt'>
  ) =>
    request<CardRequest>(
      '/consumer/cards/apply',
      {
        method: 'POST',
        body: JSON.stringify(data),
      },
      true
    ),

  uploadImage: async (uri: string, fileName = 'upload.jpg', mimeType = 'image/jpeg', folder = 'avatars'): Promise<string> => {
    const formData = new FormData();
    formData.append('file', {
      uri,
      name: fileName,
      type: mimeType,
    } as any);
    formData.append('folder', folder);

    const data = await request<{ success: boolean; url: string }>(
      '/upload',
      {
        method: 'POST',
        body: formData,
      },
      true
    );
    return data.url;
  },

  // Notifications
  getNotifications: () => request<AppNotification[]>('/consumer/notifications', {}, true),

  markNotificationRead: (id: string) =>
    request<{ success: boolean }>(`/consumer/notifications/${id}/read`, { method: 'PUT' }, true),

  markAllNotificationsRead: () =>
    request<{ success: boolean }>('/consumer/notifications/read-all', { method: 'PUT' }, true),

  deleteNotification: (id: string) =>
    request<{ success: boolean; id?: string }>(`/consumer/notifications/${id}`, { method: 'DELETE' }, true),

  clearAllNotifications: () =>
    request<{ success: boolean; deletedCount?: number }>('/consumer/notifications/clear-all', { method: 'DELETE' }, true),
};
