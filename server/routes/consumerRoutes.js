const express = require('express');
const router = express.Router();
const { OAuth2Client } = require('google-auth-library');
const Consumer = require('../models/Consumer');
const OtpToken = require('../models/OtpToken');
const DuesPlan = require('../models/DuesPlan');
const Payment = require('../models/Payment');
const CardType = require('../models/CardType');
const CardRequest = require('../models/CardRequest');
const AppNotification = require('../models/AppNotification');
const ActivityLog = require('../models/ActivityLog');
const {
  emitConsumerUpdated,
  emitDuesUpdated,
  emitPaymentRecorded,
  emitNotification,
} = require('../services/socketService');
const { createRazorpayOrder, verifyRazorpaySignature, RAZORPAY_KEY_ID } = require('../config/razorpay');
const { generateOtp, sendOtpEmail } = require('../config/mailer');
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

function maskEmail(email) {
  if (!email || !email.includes('@')) return email;
  const [user, domain] = email.split('@');
  if (user.length <= 2) return `${user[0]}***@${domain}`;
  return `${user[0]}${'*'.repeat(Math.max(user.length - 2, 3))}${user[user.length - 1]}@${domain}`;
}

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;

const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET);

async function verifyGooglePayload({ credential, accessToken }) {
  if (credential) {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.email) {
      throw new Error('Invalid Google ID token payload');
    }
    return {
      googleId: payload.sub,
      email: payload.email.trim().toLowerCase(),
      name: payload.name || payload.email.split('@')[0],
      avatarUrl: payload.picture || '',
      emailVerified: Boolean(payload.email_verified),
    };
  }

  if (accessToken) {
    const tokenInfo = await googleClient.getTokenInfo(accessToken);
    if (tokenInfo.aud && tokenInfo.aud !== GOOGLE_CLIENT_ID) {
      throw new Error('Google OAuth token client ID mismatch');
    }
    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!userRes.ok) {
      throw new Error('Failed to fetch Google user profile');
    }
    const profile = await userRes.json();
    const email = (profile.email || tokenInfo.email || '').trim().toLowerCase();
    if (!email) {
      throw new Error('Google account did not return an email address');
    }
    return {
      googleId: profile.sub || tokenInfo.sub,
      email,
      name: profile.name || email.split('@')[0],
      avatarUrl: profile.picture || '',
      emailVerified: Boolean(profile.email_verified),
    };
  }

  throw new Error('Google credential or accessToken is required');
}

// Auth helper middleware
function getConsumerId(req) {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (token.startsWith('jwt-token-')) {
      return token.replace('jwt-token-', '');
    }
    if (token) return token;
  }
  return req.headers['x-consumer-id'] || req.query?.consumerId || req.body?.consumerId || null;
}

// 1. Consumer Login
router.post('/auth/login', async (req, res) => {
  try {
    const { identifier, password } = req.body;
    if (!identifier || !password) {
      return res.status(400).json({ error: 'Identifier and password are required' });
    }

    const cleanId = identifier.trim().toLowerCase();
    const consumer = await Consumer.findOne({
      $or: [
        { email: cleanId },
        { mobile: identifier.trim() },
        { accountNumber: identifier.trim() },
        { id: identifier.trim() }
      ]
    });

    if (!consumer || consumer.passwordHash !== password) {
      return res.status(401).json({ error: 'Invalid mobile, account number, or password' });
    }

    // Allow suspended / blocked users to log in so they can clearly view their card status and settle existing EMIs
    const cObj = consumer.toObject();
    const ltvLimitPercent = normalizeLtvPercent(cObj.ltvLimitPercent ?? cObj.itvLimitPercent, 100);
    const session = {
      userType: 'consumer',
      token: `jwt-token-${consumer.id}`,
      consumer: {
        ...cObj,
        ltvLimitPercent,
        itvLimitPercent: ltvLimitPercent,
        usableCreditLimit: calculateUsableLtvLimit(cObj.creditLimit, ltvLimitPercent),
      },
      expiresAt: new Date(Date.now() + 86400000).toISOString()
    };

    return res.json(session);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 2. Consumer Signup - Step 1: Send Registration OTP to Email
router.post('/auth/signup/send-otp', async (req, res) => {
  try {
    const { fullName, mobile, email } = req.body;
    if (!fullName || !mobile || !email) {
      return res.status(400).json({ error: 'Full name, mobile number, and email are required' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanMobile = mobile.trim();

    const existing = await Consumer.findOne({
      $or: [{ email: cleanEmail }, { mobile: cleanMobile }],
    });
    if (existing) {
      if (existing.email === cleanEmail) {
        return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      }
      return res.status(409).json({ error: 'An account with this mobile number already exists.' });
    }

    const otp = generateOtp();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    await OtpToken.deleteMany({ email: cleanEmail, purpose: 'signup' });
    await OtpToken.create({
      email: cleanEmail,
      otp,
      purpose: 'signup',
      expiresAt,
    });

    try {
      await sendOtpEmail({
        to: cleanEmail,
        otp,
        purpose: 'signup',
        name: fullName.trim(),
      });
    } catch (mailErr) {
      console.error('SMTP Email sending error:', mailErr);
      return res.status(500).json({
        error: `Failed to deliver verification email to ${cleanEmail}. Please check your email address.`,
      });
    }

    return res.json({
      success: true,
      message: `Verification code sent to ${cleanEmail}`,
      email: cleanEmail,
      expiresInMinutes: 10,
    });
  } catch (err) {
    console.error('Sign-up send-otp error:', err);
    return res.status(500).json({ error: err.message || 'Failed to send verification code' });
  }
});

// 2b. Consumer Signup - Step 2: Verify OTP and Create Account
router.post('/auth/signup/verify', async (req, res) => {
  try {
    const { fullName, mobile, email, password, address, otp } = req.body;
    if (!fullName || !mobile || !email || !password || !otp) {
      return res.status(400).json({ error: 'Full name, mobile, email, password, and OTP are required' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanMobile = mobile.trim();

    const tokenDoc = await OtpToken.findOne({
      email: cleanEmail,
      otp: otp.trim(),
      purpose: 'signup',
      expiresAt: { $gt: new Date() },
    });

    if (!tokenDoc) {
      return res.status(400).json({ error: 'Invalid or expired verification code. Please request a new code.' });
    }

    const existing = await Consumer.findOne({
      $or: [{ email: cleanEmail }, { mobile: cleanMobile }],
    });
    if (existing) {
      return res.status(409).json({ error: 'An account with this mobile or email already exists' });
    }

    const id = `c_${Date.now().toString(36)}`;
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const accountNumber = `AKR1000${randomSuffix}`;

    const newConsumer = await Consumer.create({
      id,
      name: fullName.trim(),
      mobile: cleanMobile,
      email: cleanEmail,
      address: address || '',
      accountNumber,
      passwordHash: password,
      status: 'active',
      cardApproved: false,
      creditLimit: 0,
      cardStatus: 'not_applied',
    });

    // Remove consumed OTP
    await OtpToken.deleteMany({ email: cleanEmail, purpose: 'signup' });

    const session = {
      userType: 'consumer',
      token: `jwt-token-${newConsumer.id}`,
      consumer: newConsumer.toObject(),
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    };

    return res.status(201).json(session);
  } catch (err) {
    console.error('Sign-up verify error:', err);
    return res.status(500).json({ error: err.message || 'Registration failed' });
  }
});

// Backward-compatible direct signup route (handles optional otp)
router.post('/auth/signup', async (req, res) => {
  try {
    const { fullName, mobile, email, password, address, otp } = req.body;
    if (!fullName || !mobile || !email || !password) {
      return res.status(400).json({ error: 'Full name, mobile, email, and password are required' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanMobile = mobile.trim();

    if (otp) {
      const tokenDoc = await OtpToken.findOne({
        email: cleanEmail,
        otp: otp.trim(),
        purpose: 'signup',
        expiresAt: { $gt: new Date() },
      });
      if (!tokenDoc) {
        return res.status(400).json({ error: 'Invalid or expired verification code' });
      }
    }

    const existing = await Consumer.findOne({ $or: [{ email: cleanEmail }, { mobile: cleanMobile }] });
    if (existing) {
      return res.status(409).json({ error: 'An account with this mobile or email already exists' });
    }

    const id = `c_${Date.now().toString(36)}`;
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const accountNumber = `AKR1000${randomSuffix}`;

    const newConsumer = await Consumer.create({
      id,
      name: fullName.trim(),
      mobile: cleanMobile,
      email: cleanEmail,
      address: address || '',
      accountNumber,
      passwordHash: password,
      status: 'active',
      cardApproved: false,
      creditLimit: 0,
      cardStatus: 'not_applied',
    });

    await OtpToken.deleteMany({ email: cleanEmail, purpose: 'signup' });

    const session = {
      userType: 'consumer',
      token: `jwt-token-${newConsumer.id}`,
      consumer: newConsumer.toObject(),
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    };

    return res.status(201).json(session);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 2a. Consumer Login with Google (Registered Accounts ONLY)
const handleGoogleLogin = async (req, res) => {
  try {
    const { credential, accessToken } = req.body || {};
    const googleProfile = await verifyGooglePayload({ credential, accessToken });

    const consumer = await Consumer.findOne({
      $or: [
        { email: googleProfile.email },
        ...(googleProfile.googleId ? [{ googleId: googleProfile.googleId }] : []),
      ],
    });

    if (!consumer) {
      return res.status(404).json({
        error: 'No account found with this Google email. Please sign up first.',
        code: 'ACCOUNT_NOT_FOUND',
        googleProfile,
      });
    }

    // Allow suspended / blocked users to log in so they can view card status & settle existing EMIs

    // Link googleId / avatarUrl if not already saved
    let updated = false;
    if (googleProfile.googleId && !consumer.googleId) {
      consumer.googleId = googleProfile.googleId;
      updated = true;
    }
    if (googleProfile.avatarUrl && !consumer.avatarUrl) {
      consumer.avatarUrl = googleProfile.avatarUrl;
      updated = true;
    }
    if (updated) {
      consumer.updatedAt = new Date();
      await consumer.save();
    }

    const cObj = consumer.toObject();
    const ltvLimitPercent = normalizeLtvPercent(cObj.ltvLimitPercent ?? cObj.itvLimitPercent, 100);
    const session = {
      userType: 'consumer',
      token: `jwt-token-${consumer.id}`,
      consumer: {
        ...cObj,
        ltvLimitPercent,
        itvLimitPercent: ltvLimitPercent,
        usableCreditLimit: calculateUsableLtvLimit(cObj.creditLimit, ltvLimitPercent),
      },
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    };

    return res.json(session);
  } catch (err) {
    return res.status(401).json({ error: err.message || 'Google authentication failed' });
  }
};

router.post('/auth/google', handleGoogleLogin);
router.post('/auth/google/login', handleGoogleLogin);

// 2b. Consumer Sign Up with Google - Step 1: Check if email is new or already registered
router.post('/auth/google/check', async (req, res) => {
  try {
    const { credential, accessToken } = req.body || {};
    const googleProfile = await verifyGooglePayload({ credential, accessToken });

    const existing = await Consumer.findOne({
      $or: [
        { email: googleProfile.email },
        ...(googleProfile.googleId ? [{ googleId: googleProfile.googleId }] : []),
      ],
    });

    if (existing) {
      return res.json({
        isNewUser: false,
        exists: true,
        message: 'An account with this Google email is already registered. Please log in with Google.',
        googleProfile,
      });
    }

    return res.json({
      isNewUser: true,
      exists: false,
      googleProfile,
    });
  } catch (err) {
    return res.status(401).json({ error: err.message || 'Failed to verify Google account' });
  }
});

// 2c. Consumer Sign Up with Google - Step 2: Complete registration with basic details
router.post('/auth/google/register', async (req, res) => {
  try {
    const { credential, accessToken, fullName, mobile, email, password, address } = req.body || {};

    // Re-verify Google token to ensure authenticity
    const googleProfile = await verifyGooglePayload({ credential, accessToken });

    const finalName = (fullName || googleProfile.name || '').trim();
    const finalMobile = (mobile || '').trim();
    const finalEmail = googleProfile.email; // Enforced from verified Google profile
    const finalPassword = password || `Google@${googleProfile.googleId.slice(-6)}`;

    if (!finalName || !finalMobile || !finalEmail || !password) {
      return res.status(400).json({ error: 'Full name, 10-digit mobile number, email, and password are required' });
    }

    if (email && email.trim().toLowerCase() !== finalEmail) {
      return res.status(400).json({ error: 'Email does not match the verified Google account' });
    }

    const existing = await Consumer.findOne({
      $or: [
        { email: finalEmail },
        { mobile: finalMobile },
        ...(googleProfile.googleId ? [{ googleId: googleProfile.googleId }] : []),
      ],
    });

    if (existing) {
      if (existing.email === finalEmail || (googleProfile.googleId && existing.googleId === googleProfile.googleId)) {
        return res.status(409).json({ error: 'An account with this Google email already exists. Please log in.' });
      }
      return res.status(409).json({ error: 'An account with this mobile number already exists.' });
    }

    const id = `c_${Date.now().toString(36)}`;
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const accountNumber = `AKR1000${randomSuffix}`;

    const newConsumer = await Consumer.create({
      id,
      name: finalName,
      mobile: finalMobile,
      email: finalEmail,
      address: address || '',
      accountNumber,
      googleId: googleProfile.googleId,
      avatarUrl: googleProfile.avatarUrl || '',
      passwordHash: finalPassword,
      status: 'active',
      cardApproved: false,
      creditLimit: 0,
      cardStatus: 'not_applied',
    });

    const session = {
      userType: 'consumer',
      token: `jwt-token-${newConsumer.id}`,
      consumer: newConsumer.toObject(),
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    };

    return res.status(201).json(session);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Google registration failed' });
  }
});

// 3. Password reset flows (Real SMTP Email Delivery via creditsupportakr@gmail.com)
router.post('/auth/forgot-password', async (req, res) => {
  try {
    const { identifier } = req.body;
    if (!identifier) {
      return res.status(400).json({ error: 'Email, mobile number, or account ID is required' });
    }

    const cleanId = identifier.trim().toLowerCase();
    const consumer = await Consumer.findOne({
      $or: [
        { email: cleanId },
        { mobile: identifier.trim() },
        { accountNumber: identifier.trim() },
        { id: identifier.trim() },
      ],
    });

    if (!consumer) {
      return res.status(404).json({ error: 'No account found matching this identifier' });
    }

    if (!consumer.email) {
      return res.status(400).json({ error: 'No email address registered for this account. Please contact support.' });
    }

    const otp = generateOtp();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    await OtpToken.deleteMany({ email: consumer.email.toLowerCase(), purpose: 'forgot_password' });
    await OtpToken.create({
      email: consumer.email.toLowerCase(),
      otp,
      purpose: 'forgot_password',
      expiresAt,
    });

    try {
      await sendOtpEmail({
        to: consumer.email,
        otp,
        purpose: 'forgot_password',
        name: consumer.name || 'Customer',
      });
    } catch (mailErr) {
      console.error('SMTP Password Reset delivery error:', mailErr);
      return res.status(500).json({
        error: `Failed to deliver verification code to ${maskEmail(consumer.email)}. Please try again later.`,
      });
    }

    return res.json({
      success: true,
      message: `Verification code sent to registered email ${maskEmail(consumer.email)}`,
      emailMasked: maskEmail(consumer.email),
      email: consumer.email,
      expiresInMinutes: 10,
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    return res.status(500).json({ error: err.message || 'Failed to send password reset code' });
  }
});

router.post('/auth/verify-otp', async (req, res) => {
  try {
    const { identifier, otp, purpose = 'forgot_password' } = req.body;
    if (!otp) {
      return res.status(400).json({ valid: false, error: 'Verification code is required' });
    }

    let targetEmail = '';
    if (identifier) {
      const cleanId = identifier.trim().toLowerCase();
      const consumer = await Consumer.findOne({
        $or: [
          { email: cleanId },
          { mobile: identifier.trim() },
          { accountNumber: identifier.trim() },
          { id: identifier.trim() },
        ],
      });
      targetEmail = consumer ? consumer.email.toLowerCase() : cleanId;
    }

    const query = {
      otp: otp.trim(),
      purpose,
      expiresAt: { $gt: new Date() },
    };
    if (targetEmail) {
      query.email = targetEmail;
    }

    const tokenDoc = await OtpToken.findOne(query);

    if (!tokenDoc) {
      return res.status(400).json({ valid: false, error: 'Invalid or expired verification code' });
    }

    tokenDoc.verified = true;
    await tokenDoc.save();

    return res.json({ valid: true, message: 'Code verified successfully' });
  } catch (err) {
    return res.status(500).json({ valid: false, error: err.message });
  }
});

router.post('/auth/reset-password', async (req, res) => {
  try {
    const { identifier, newPassword, otp } = req.body;
    if (!identifier || !newPassword) {
      return res.status(400).json({ error: 'Identifier and new password required' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const cleanId = identifier.trim().toLowerCase();
    const consumer = await Consumer.findOne({
      $or: [
        { email: cleanId },
        { mobile: identifier.trim() },
        { accountNumber: identifier.trim() },
        { id: identifier.trim() },
      ],
    });

    if (!consumer) {
      return res.status(404).json({ error: 'Consumer account not found' });
    }

    // Verify OTP was validated or validate it now
    const query = {
      email: consumer.email.toLowerCase(),
      purpose: 'forgot_password',
    };
    if (otp) {
      query.otp = otp.trim();
    } else {
      query.verified = true;
    }

    const tokenDoc = await OtpToken.findOne(query);

    if (!tokenDoc) {
      return res.status(400).json({ error: 'Please verify the OTP code first' });
    }

    consumer.passwordHash = newPassword;
    consumer.updatedAt = new Date();
    await consumer.save();

    // Clean up OTPs
    await OtpToken.deleteMany({ email: consumer.email.toLowerCase(), purpose: 'forgot_password' });

    return res.json({ success: true, message: 'Password reset successful' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to reset password' });
  }
});

// 4. Consumer Profile
router.get('/profile', async (req, res) => {
  const consumerId = getConsumerId(req);
  if (!consumerId) return res.status(401).json({ error: 'Unauthorized' });

  const consumer = await Consumer.findOne({ id: consumerId });
  if (!consumer) return res.status(404).json({ error: 'Consumer not found' });
  const cObj = consumer.toObject();
  const ltvLimitPercent = normalizeLtvPercent(cObj.ltvLimitPercent ?? cObj.itvLimitPercent, 100);
  return res.json({
    ...cObj,
    ltvLimitPercent,
    itvLimitPercent: ltvLimitPercent,
    usableCreditLimit: calculateUsableLtvLimit(cObj.creditLimit, ltvLimitPercent),
  });
});

router.put('/profile', async (req, res) => {
  const consumerId = getConsumerId(req);
  if (!consumerId) return res.status(401).json({ error: 'Unauthorized' });

  // Prevent consumer from self-modifying admin-controlled creditLimit, ltvLimitPercent, cardStatus, or cardApproved
  const {
    creditLimit: _ignoredLimit,
    ltvLimitPercent: _ignoredLtv,
    itvLimitPercent: _ignoredItv,
    usableCreditLimit: _ignoredUsable,
    cardApproved: _ignoredApproved,
    cardStatus: _ignoredCardStatus,
    status: _ignoredStatus,
    ...safeProfileUpdates
  } = req.body || {};

  const updated = await Consumer.findOneAndUpdate({ id: consumerId }, { $set: safeProfileUpdates }, { new: true });
  return res.json(updated);
});

// 5. Consumer Dues & EMIs
router.get('/dues', async (req, res) => {
  const consumerId = getConsumerId(req);
  if (!consumerId) return res.status(401).json({ error: 'Unauthorized' });

  const consumer = await Consumer.findOne({ id: consumerId });
  const creditLimit = consumer ? (Number(consumer.creditLimit) || 0) : 0;
  const ltvLimitPercent = normalizeLtvPercent(consumer?.ltvLimitPercent ?? consumer?.itvLimitPercent, 100);
  const usableCreditLimit = calculateUsableLtvLimit(creditLimit, ltvLimitPercent);

  const plans = await DuesPlan.find({ consumerId, status: 'active' });
  const allPlans = await DuesPlan.find({ consumerId });

  const enrichedPlans = plans.map(p => enrichPlanWithOverdue(p));
  const enrichedAllPlans = allPlans.map(p => enrichPlanWithOverdue(p));

  let totalOutstanding = 0;
  let nextEmiAmount = 0;
  let nextEmiDate = '';
  let dueStatus = 'no_dues';

  if (enrichedPlans.length > 0) {
    totalOutstanding = enrichedPlans.reduce((acc, p) => acc + (p.outstandingAmount || 0), 0);
    const overduePlans = enrichedPlans.filter(p => p.isOverdue);

    if (overduePlans.length > 0) {
      dueStatus = 'overdue';
      // Sum the accumulated overdue EMIs across all overdue plans
      nextEmiAmount = overduePlans.reduce((sum, p) => sum + p.overdueEmiTotal, 0);
      const sortedOverdue = [...overduePlans].sort((a, b) => new Date(a.nextEmiDate).getTime() - new Date(b.nextEmiDate).getTime());
      nextEmiDate = sortedOverdue[0].nextEmiDate;
    } else {
      const sortedByDate = [...enrichedPlans].sort((a, b) => new Date(a.nextEmiDate).getTime() - new Date(b.nextEmiDate).getTime());
      nextEmiAmount = sortedByDate[0].emiAmount;
      nextEmiDate = sortedByDate[0].nextEmiDate;

      const now = new Date();
      const emiDate = new Date(nextEmiDate);
      const diffDays = Math.ceil((emiDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      dueStatus = diffDays <= 7 ? 'due_soon' : 'on_time';
    }
  }

  const availableCredit = Math.max(0, usableCreditLimit - totalOutstanding);

  return res.json({
    creditLimit,
    ltvLimitPercent,
    itvLimitPercent: ltvLimitPercent,
    usableCreditLimit,
    availableCredit,
    totalOutstanding,
    nextEmiAmount,
    nextEmiDate,
    isDueSoon: dueStatus === 'due_soon',
    dueStatus,
    plans: enrichedPlans,
    allPlans: enrichedAllPlans
  });
});

// 6. Payment initiation (Razorpay Order Creation & Verification)
router.post('/razorpay/create-order', async (req, res) => {
  try {
    const consumerId = getConsumerId(req);
    if (!consumerId) return res.status(401).json({ error: 'Unauthorized' });

    const { planId, amount } = req.body;
    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      return res.status(400).json({ error: 'Valid payment amount is required' });
    }

    const consumer = await Consumer.findOne({ id: consumerId });
    let planTitle = 'Weekly EMI Installment';
    if (planId && planId !== 'all') {
      const plan = await DuesPlan.findOne({ id: planId, consumerId });
      if (plan) planTitle = plan.title || 'Weekly EMI Installment';
    }

    const order = await createRazorpayOrder({
      amount: numAmount,
      currency: 'INR',
      receipt: `rcpt_${Date.now().toString(36)}`,
      notes: {
        consumerId: consumerId,
        consumerName: consumer?.name || 'Customer',
        consumerMobile: consumer?.mobile || '-',
        planId: planId || 'all',
        planTitle,
      },
    });

    return res.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: RAZORPAY_KEY_ID,
      planTitle,
    });
  } catch (err) {
    console.error('Razorpay order creation error:', err);
    return res.status(500).json({ error: err.message || 'Failed to create payment order' });
  }
});

router.post('/razorpay/verify-payment', async (req, res) => {
  try {
    const consumerId = getConsumerId(req);
    if (!consumerId) return res.status(401).json({ error: 'Unauthorized' });

    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      planId,
      amount,
      mode = 'UPI',
    } = req.body;

    if (!razorpay_payment_id || !razorpay_order_id || !razorpay_signature) {
      return res.status(400).json({ error: 'Incomplete Razorpay payment response' });
    }

    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      return res.status(400).json({ error: 'Invalid payment amount' });
    }

    // 1. Verify signature
    const isValid = verifyRazorpaySignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
    });

    if (!isValid) {
      return res.status(400).json({ error: 'Payment signature verification failed' });
    }

    // 2. Check duplicate idempotent processing
    const existingPayment = await Payment.findOne({ transactionRef: razorpay_payment_id });
    if (existingPayment) {
      return res.json({
        success: true,
        paymentId: existingPayment.id,
        transactionRef: existingPayment.transactionRef,
        amount: existingPayment.amount,
        paidAt: existingPayment.createdAt,
        message: 'Payment verified and recorded',
      });
    }

    const consumer = await Consumer.findOne({ id: consumerId });
    let planTypeId = 'pt_loan_emi';
    let planTitle = 'Weekly EMI';
    let totalLateFeePaid = 0;
    let totalEmisCovered = 0;

    // 3. Update Plan & Schedule (paying pending late fee first, then EMI principal)
    if (planId && planId !== 'all') {
      const plan = await DuesPlan.findOne({ id: planId, consumerId });
      if (plan) {
        planTypeId = plan.planTypeId || 'pt_loan_emi';
        planTitle = plan.title || 'Weekly EMI';
        const settlement = applyPaymentToPlanDoc(plan, numAmount);
        totalLateFeePaid = settlement.lateFeePaid;
        totalEmisCovered = settlement.emisCovered;

        plan.outstandingAmount = settlement.newOutstanding;
        plan.remainingEmis = settlement.newRemainingEmis;
        plan.partialEmiPaid = settlement.newPartialEmiPaid;
        plan.status = settlement.newStatus;
        plan.nextEmiDate = settlement.nextEmiDate;
        plan.overdueAmount = settlement.newOverdueAmount;
        plan.missedWeeks = settlement.missedWeeks;
        plan.missedMonths = settlement.missedMonths;
        await plan.save();
      }
    } else {
      // Pay All: Allocate across active plans (settling late fee first on each plan)
      const activePlans = await DuesPlan.find({ consumerId, status: 'active' }).sort({ nextEmiDate: 1 });
      let remainingToApply = numAmount;
      for (const p of activePlans) {
        if (remainingToApply <= 0) break;
        const maxNeededForPlan = (Number(p.outstandingAmount) || 0) + (Number(p.overdueAmount) || 0);
        const deduction = Math.min(remainingToApply, maxNeededForPlan);
        const settlement = applyPaymentToPlanDoc(p, deduction);
        totalLateFeePaid += settlement.lateFeePaid;
        totalEmisCovered += settlement.emisCovered;

        p.outstandingAmount = settlement.newOutstanding;
        p.remainingEmis = settlement.newRemainingEmis;
        p.partialEmiPaid = settlement.newPartialEmiPaid;
        p.status = settlement.newStatus;
        p.nextEmiDate = settlement.nextEmiDate;
        p.overdueAmount = settlement.newOverdueAmount;
        p.missedWeeks = settlement.missedWeeks;
        p.missedMonths = settlement.missedMonths;
        await p.save();
        remainingToApply -= deduction;
      }
    }

    // 4. Record Payment document in MongoDB
    const paymentId = `pay_${Date.now().toString(36)}`;
    const matchedPlanForRecord = planId && planId !== 'all' ? await DuesPlan.findOne({ id: planId, consumerId }) : null;
    const baseEmiDesc =
      totalEmisCovered > 0
        ? `${totalEmisCovered} Weekly EMI${totalEmisCovered > 1 ? 's' : ''} Paid`
        : 'Partial EMI Settlement';
    const installmentDesc =
      totalLateFeePaid > 0
        ? `${baseEmiDesc} + ₹${totalLateFeePaid.toLocaleString('en-IN')} Late Fee`
        : baseEmiDesc;

    const payment = await Payment.create({
      id: paymentId,
      transactionRef: razorpay_payment_id,
      consumerId,
      planId: planId || 'plan_all',
      planTypeId,
      planTitle: matchedPlanForRecord ? matchedPlanForRecord.title : (planId === 'all' ? 'All Active EMI Plans' : planTitle || 'Weekly EMI Repayment'),
      planReference: matchedPlanForRecord ? matchedPlanForRecord.referenceNumber : '',
      amount: numAmount,
      lateFeePaid: totalLateFeePaid,
      installmentDescription: installmentDesc,
      mode: mode || 'UPI',
      status: 'success',
      reference: `RZP/${razorpay_payment_id}`,
      source: 'online',
      recordedBy: consumer?.name ? `Customer (${consumer.name})` : 'Customer (Online)',
      createdAt: new Date().toISOString(),
    });

    // 5. In-app Notification for customer
    await AppNotification.create({
      id: `notif_${Date.now()}`,
      consumerId,
      title: 'Weekly EMI Payment Successful!',
      message: `₹${numAmount.toLocaleString('en-IN')} paid via Razorpay for ${planTitle}. Ref: ${razorpay_payment_id}`,
      type: 'payment',
      read: false,
      createdAt: new Date().toISOString(),
    });

    // 6. Activity Log for admin audit
    try {
      await ActivityLog.create({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        adminUser: consumer?.name || 'Customer Online',
        action: 'ONLINE_EMI_PAYMENT',
        consumerId,
        consumerName: consumer?.name || 'Customer',
        oldValue: `Plan: ${planTitle}`,
        newValue: `₹${numAmount.toLocaleString('en-IN')} paid via Razorpay (${razorpay_payment_id})`,
      });
    } catch (e) {
      console.warn('ActivityLog recording skipped:', e.message);
    }

    // Real-Time Notification & Sync Dispatch
    emitPaymentRecorded(payment);
    emitDuesUpdated(consumerId, { planId, amount: numAmount });
    emitNotification(consumerId, {
      id: `notif_${Date.now()}`,
      title: 'Weekly EMI Payment Successful!',
      message: `₹${numAmount.toLocaleString('en-IN')} paid via Razorpay for ${planTitle}.`,
    });

    return res.json({
      success: true,
      paymentId: payment.id,
      transactionRef: razorpay_payment_id,
      amount: numAmount,
      paidAt: payment.createdAt,
      message: 'Weekly EMI payment verified & recorded successfully',
    });
  } catch (err) {
    console.error('Razorpay verification error:', err);
    return res.status(500).json({ error: err.message || 'Payment verification failed' });
  }
});

// Fallback payment initiation
router.post('/payments/initiate', async (req, res) => {
  try {
    const consumerId = getConsumerId(req);
    if (!consumerId) return res.status(401).json({ error: 'Unauthorized' });

    const { planId, amount, mode } = req.body;
    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Invalid payment amount' });
    }

    const txnRef = `TXN-AKR-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

    let planTypeId = 'pt_loan_emi';
    if (planId && planId !== 'all') {
      const plan = await DuesPlan.findOne({ id: planId, consumerId });
      if (plan) {
        planTypeId = plan.planTypeId || 'pt_loan_emi';
        const numAmt = Number(amount);
        const settlement = applyPaymentToPlanDoc(plan, numAmt);
        plan.outstandingAmount = settlement.newOutstanding;
        plan.remainingEmis = settlement.newRemainingEmis;
        plan.partialEmiPaid = settlement.newPartialEmiPaid;
        plan.status = settlement.newStatus;
        plan.nextEmiDate = settlement.nextEmiDate;
        plan.overdueAmount = settlement.newOverdueAmount;
        plan.missedWeeks = settlement.missedWeeks;
        plan.missedMonths = settlement.missedMonths;
        await plan.save();
      }
    }

    const payment = await Payment.create({
      id: `pay_${Date.now().toString(36)}`,
      transactionRef: txnRef,
      consumerId,
      planId: planId || 'plan_all',
      planTypeId,
      amount,
      mode: mode || 'UPI',
      status: 'success',
      reference: `UPI/${Math.floor(100000000000 + Math.random() * 900000000000)}`,
      source: 'online',
      recordedBy: 'Customer (Online)',
    });

    return res.json({
      success: true,
      transactionRef: txnRef,
      paymentId: payment.id,
      amount,
      mode,
      paidAt: payment.createdAt,
      message: 'Payment received successfully'
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 7. Payment history & Receipt
router.get('/payments', async (req, res) => {
  const consumerId = getConsumerId(req);
  if (!consumerId) return res.status(401).json({ error: 'Unauthorized' });

  const [payments, plans] = await Promise.all([
    Payment.find({ consumerId }).sort({ createdAt: -1 }).lean(),
    DuesPlan.find({ consumerId }).lean(),
  ]);

  const planMap = new Map();
  plans.forEach(p => {
    planMap.set(p.id, p);
  });

  const enrichedPayments = payments.map(p => {
    const matchedPlan = planMap.get(p.planId);
    const planTitle = p.planTitle || matchedPlan?.title || (p.planId === 'all' || p.planId === 'plan_all' ? 'All Active EMI Plans' : 'Weekly EMI Repayment');
    const planReference = p.planReference || matchedPlan?.referenceNumber || '';
    const emiAmount = matchedPlan?.emiAmount || 0;

    let installmentDescription = p.installmentDescription || '';
    if (!installmentDescription) {
      const feePaid = Number(p.lateFeePaid) || 0;
      const emiPortion = Math.max(0, p.amount - feePaid);
      if (emiAmount > 0 && emiPortion > 0) {
        const weeksCovered = Math.max(1, Math.round(emiPortion / emiAmount));
        installmentDescription =
          weeksCovered > 1 ? `${weeksCovered} Weekly EMIs Paid` : '1 Weekly EMI Paid';
      } else {
        installmentDescription = 'Weekly EMI Repayment';
      }
      if (feePaid > 0) {
        installmentDescription += ` + ₹${feePaid.toLocaleString('en-IN')} Late Fee`;
      }
    }

    return {
      ...p,
      planTitle,
      planReference,
      productName: matchedPlan?.productName || '',
      installmentDescription,
      planRemainingEmis: matchedPlan?.remainingEmis,
      planTotalEmis: matchedPlan?.totalEmis,
      planOutstandingAmount: matchedPlan?.outstandingAmount,
    };
  });

  return res.json(enrichedPayments);
});

router.get(['/payments/:id', '/payments/:id(*)'], async (req, res) => {
  try {
    const rawId = req.params.id || req.params[0] || '';
    const searchId = decodeURIComponent(rawId);

    const payment = await Payment.findOne({
      $or: [
        { id: searchId },
        { transactionRef: searchId },
        { reference: searchId },
        { id: rawId },
        { transactionRef: rawId },
        { reference: rawId },
      ],
    }).lean();

    if (!payment) {
      return res.status(404).json({ error: 'Payment receipt not found' });
    }

    // Attach consumer & plan info for rich standalone receipt rendering
    const [consumer, plan] = await Promise.all([
      Consumer.findOne({ id: payment.consumerId }).lean(),
      DuesPlan.findOne({ id: payment.planId }).lean(),
    ]);

    return res.json({
      ...payment,
      consumerName: consumer?.name || '',
      consumerAccountNumber: consumer?.accountNumber || '',
      planTitle: plan?.title || (payment.planId === 'all' ? 'All Overdue EMIs' : 'EMI Payment'),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 8. Cards & Notifications
router.get('/cards', async (req, res) => {
  const cards = await CardType.find({ enabled: true });
  return res.json(cards);
});

router.post('/cards/apply', async (req, res) => {
  try {
    const consumerId = getConsumerId(req);
    const id = `req_${Date.now().toString(36)}`;
    const refNum = `CR-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const targetConsumerId = consumerId || req.body.consumerId;

    // Strip any client-injected CIBIL fields; CIBIL/CRIF is generated server-side for Admin review only
    const {
      cibilReport: _ignoredReport,
      cibilScore: _ignoredScore,
      cibilScoreBand: _ignoredBand,
      cibilMode: _ignoredMode,
      cibilBureau: _ignoredBureau,
      cibilStatus: _ignoredStatus,
      cibilErrorMessage: _ignoredErr,
      cibilReferenceNumber: _ignoredRef,
      ...safeBody
    } = req.body;

    // Strictly CRIF High Mark only
    const selectedBureau = 'crif';
    let resolvedReport = null;
    let cibilStatus = 'pending';
    let cibilErrorMessage = undefined;
    if (safeBody.phone && safeBody.panNumber) {
      try {
        resolvedReport = await fetchCreditReport({
          bureau: selectedBureau,
          fullName: safeBody.fullName,
          mobileNo: safeBody.phone,
          pan: safeBody.panNumber,
          dateOfBirth: safeBody.dateOfBirth,
          address: safeBody.address,
          customerConsent: safeBody.customerConsent || DEFAULT_CONSENT_TEXT,
        });
        cibilStatus = 'verified';
      } catch (cibilErr) {
        cibilStatus = cibilErr.isNoRecord ? 'no_record' : 'error';
        cibilErrorMessage = cibilErr.message;
        console.warn('Silent Credit Report generation on apply:', selectedBureau, cibilStatus, cibilErr.message);
      }
    }

    const cardRequest = await CardRequest.create({
      ...safeBody,
      id,
      referenceNumber: refNum,
      consumerId: targetConsumerId,
      customerConsent: safeBody.customerConsent || DEFAULT_CONSENT_TEXT,
      cibilBureau: selectedBureau,
      cibilScore: resolvedReport?.score,
      cibilScoreBand: resolvedReport?.scoreBand,
      cibilMode: resolvedReport?.mode ?? ((process.env.SATMAT_MODE || 'test').toLowerCase() === 'live' ? 'live' : 'test'),
      cibilStatus,
      ...(cibilErrorMessage ? { cibilErrorMessage } : {}),
      cibilReferenceNumber: resolvedReport?.referenceNumber,
      ...(resolvedReport ? { cibilReport: resolvedReport } : {}),
      status: 'pending',
    });

    const consumerSetPatch = {
      cardStatus: 'pending',
      ...(safeBody.profileImage ? { avatarUrl: safeBody.profileImage, updatedAt: new Date() } : {}),
    };

    if (targetConsumerId) {
      await Consumer.updateOne(
        { id: targetConsumerId },
        { $set: consumerSetPatch }
      );
    } else if (req.body.phone || req.body.email) {
      await Consumer.updateOne(
        { $or: [{ mobile: req.body.phone }, { email: req.body.email }] },
        { $set: consumerSetPatch }
      );
    }

    const resolvedConsumer = targetConsumerId
      ? await Consumer.findOne({ id: targetConsumerId })
      : await Consumer.findOne({ $or: [{ mobile: req.body.phone }, { email: req.body.email }] });
    const resolvedConsumerId = resolvedConsumer?.id;

    if (resolvedConsumer && safeBody.profileImage) {
      emitConsumerUpdated(resolvedConsumer.toObject());
    }

    if (resolvedConsumerId) {
      await AppNotification.create({
        id: `notif_${Date.now().toString(36)}`,
        consumerId: resolvedConsumerId,
        title: 'Card Application Submitted',
        message: `Your application for the ${req.body.cardTypeName || 'AKR EMI Privilege Card'} (Ref: ${refNum}) has been submitted successfully and is under verification.`,
        type: 'general',
        read: false,
      });
    }

    // Never expose CIBIL score or report back to consumer
    const responseObj = cardRequest.toObject ? cardRequest.toObject() : { ...cardRequest };
    delete responseObj.cibilReport;
    delete responseObj.cibilScore;
    delete responseObj.cibilScoreBand;
    delete responseObj.cibilMode;
    delete responseObj.cibilBureau;
    delete responseObj.cibilStatus;
    delete responseObj.cibilErrorMessage;
    delete responseObj.cibilReferenceNumber;
    return res.status(201).json(responseObj);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/cards/my-requests', async (req, res) => {
  try {
    const consumerId = getConsumerId(req);
    if (!consumerId) return res.json([]);
    const consumer = await Consumer.findOne({ id: consumerId });
    const filter = {
      $or: [
        { consumerId },
        ...(consumer ? [{ phone: consumer.mobile }, { email: consumer.email }] : [])
      ]
    };
    const requests = await CardRequest.find(filter)
      .select('-cibilReport -cibilScore -cibilScoreBand -cibilMode -cibilBureau -cibilStatus -cibilErrorMessage -cibilReferenceNumber')
      .sort({ createdAt: -1 });
    return res.json(requests);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/notifications', async (req, res) => {
  const consumerId = getConsumerId(req);
  const notifications = await AppNotification.find({
    $or: [{ consumerId: null }, { consumerId }]
  }).sort({ createdAt: -1 });
  return res.json(notifications);
});

router.put('/notifications/:id/read', async (req, res) => {
  await AppNotification.updateOne({ id: req.params.id }, { $set: { read: true } });
  return res.json({ success: true });
});

router.put('/notifications/read-all', async (req, res) => {
  const consumerId = getConsumerId(req);
  await AppNotification.updateMany({ $or: [{ consumerId: null }, { consumerId }] }, { $set: { read: true } });
  return res.json({ success: true });
});

// Clear all notifications for the consumer
router.delete('/notifications/clear-all', async (req, res) => {
  try {
    const consumerId = getConsumerId(req);
    const filter = consumerId ? { $or: [{ consumerId: null }, { consumerId }] } : {};
    const result = await AppNotification.deleteMany(filter);
    return res.json({ success: true, deletedCount: result.deletedCount });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Register / Unregister Expo Push Notification Token
router.post('/push-token', async (req, res) => {
  try {
    const consumerId = getConsumerId(req);
    if (!consumerId) return res.status(401).json({ error: 'Unauthorized' });

    const { expoPushToken } = req.body || {};
    if (!expoPushToken || typeof expoPushToken !== 'string') {
      return res.status(400).json({ error: 'Valid expoPushToken is required' });
    }

    await Consumer.updateOne(
      { id: consumerId },
      { $addToSet: { expoPushTokens: expoPushToken.trim() } }
    );
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete('/push-token', async (req, res) => {
  try {
    const consumerId = getConsumerId(req);
    if (!consumerId) return res.status(401).json({ error: 'Unauthorized' });

    const { expoPushToken } = req.body || {};
    if (expoPushToken) {
      await Consumer.updateOne(
        { id: consumerId },
        { $pull: { expoPushTokens: expoPushToken.trim() } }
      );
    }
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Delete individual notification by ID
router.delete('/notifications/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const mongoose = require('mongoose');
    const isObjectId = mongoose.Types.ObjectId.isValid(id);
    const result = await AppNotification.deleteOne({
      $or: [{ id }, ...(isObjectId ? [{ _id: id }] : [])]
    });
    return res.json({ success: true, deletedCount: result.deletedCount, id });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
