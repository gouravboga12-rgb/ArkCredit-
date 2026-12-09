const crypto = require('crypto');

const DEFAULT_CONSENT_TEXT =
  process.env.SATMAT_CONSENT_TEXT ||
  'I hereby authorize Pooja Finstock International Limited (PFIL Finance) to fetch and verify my credit report from authorized credit bureaus';

function splitFullName(fullName = '') {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return { firstName: 'Applicant', lastName: 'User' };
  if (parts.length === 1) return { firstName: parts[0], lastName: parts[0] };
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
}

function getScoreBand(score) {
  const num = Number(score);
  if (!num || Number.isNaN(num)) return 'Not Scored';
  if (num >= 750) return 'Excellent';
  if (num >= 700) return 'Good';
  if (num >= 650) return 'Fair';
  return 'Needs Review';
}

function generateUniqueReferenceNumber(prefix = 'AKRCIBIL') {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}_${Date.now()}_${rand}`;
}

/**
 * Deterministic test profile generator adhering strictly to Satmat API v7.2
 * Section #14: Credit Report Trans Union API (/uat-credit-report-transunion-api).
 */
function buildTestTransUnionResponse({
  referenceNumber,
  mobileNo,
  firstName,
  lastName,
  pan,
  address,
}) {
  const normalizedPan = String(pan || 'ABCDE1234F').toUpperCase();
  const normalizedPhone = String(mobileNo || '9876543210').replace(/\D/g, '').slice(-10);

  // Deterministic score generation so repeated tests on same PAN stay consistent.
  // Tip for QA: PAN starting with "LOW" or ending in "9Z" generates a low-score risk profile (<630)
  // so admins can also test rejecting low-CIBIL applicants.
  let riskScore = 746;
  let onTimePaymentHistory = '100';
  let creditCardUtilization = '18';
  let pastDuePrimary = '0';
  let isRiskyProfile = false;

  if (normalizedPan.startsWith('LOW') || normalizedPan.endsWith('9Z')) {
    riskScore = 612;
    onTimePaymentHistory = '74';
    creditCardUtilization = '86';
    pastDuePrimary = '14500';
    isRiskyProfile = true;
  } else {
    const hash = crypto.createHash('sha256').update(normalizedPan + normalizedPhone).digest();
    const offset = hash[0] % 135; // 695 .. 829
    riskScore = 695 + offset;
    onTimePaymentHistory = riskScore >= 750 ? '100' : '96';
    creditCardUtilization = riskScore >= 750 ? '12' : '31';
  }

  const populationRank = String(Math.max(5, Math.min(95, Math.round((900 - riskScore) / 6))));
  const requestId = `REQ_${Date.now()}`;
  const txnId = `test-${crypto.randomUUID ? crypto.randomUUID() : Date.now()}`;
  const borrowerKey = String(Math.floor(1000000000 + (crypto.createHash('md5').update(normalizedPan).digest().readUInt32BE(0) % 8000000000)));
  const nowIso = new Date().toISOString().replace('Z', '+05:30');
  const todayDateOnly = new Date().toISOString().slice(0, 10) + '+05:30';

  const tradelines = [
    {
      accountTypeAbbreviation: 'Personal Loan',
      accountTypeDescription: 'Personal Loan',
      accountTypeSymbol: '05',
      Tradeline: {
        DisputeFlag: { symbol: '', description: '', rank: '100000', abbreviation: '' },
        creditorName: 'STATE BANK OF INDIA',
        branch: 'MAIN',
        highBalance: '150000',
        dateOpened: '2025-01-05+05:30',
        dateReported: todayDateOnly,
        accountsSoldTo: '',
        bureau: 'CIBIL',
        writtenOffAmtTotal: '-1',
        PayStatus: { symbol: isRiskyProfile ? '02' : '00', description: '', rank: '100000', abbreviation: '' },
        currentBalance: isRiskyProfile ? '118500' : '59384',
        subscriberCode: '3300001',
        AccountDesignator: { symbol: '1', description: 'Individual', rank: '100000', abbreviation: '' },
        dateAccountStatus: todayDateOnly,
        accountNumber: `TYG9789${normalizedPhone.slice(-4)}`,
        AccountCondition: { symbol: 'Active', description: 'Open', rank: '100000', abbreviation: '' },
        GrantedTrade: {
          interestRate: '11.50',
          PaymentFrequency: { symbol: '03', description: 'Monthly', rank: '100000', abbreviation: '' },
          serialNumber: '3991224849',
          PayStatusHistory: {
            endDate: '2026-01-01+05:30',
            startDate: '2026-10-01+05:30',
            MonthlyPayStatus: isRiskyProfile
              ? [
                  { date: '2026-10-01+05:30', status: '45' },
                  { date: '2026-09-01+05:30', status: '30' },
                  { date: '2026-08-01+05:30', status: '0' },
                  { date: '2026-07-01+05:30', status: '15' },
                ]
              : [
                  { date: '2026-10-01+05:30', status: '0' },
                  { date: '2026-09-01+05:30', status: '0' },
                  { date: '2026-08-01+05:30', status: '0' },
                  { date: '2026-07-01+05:30', status: '0' },
                ],
            status: isRiskyProfile ? '45,30,0,15,' : '0,0,0,0,',
          },
          EMIAmount: '4394',
          WorstPayStatus: { symbol: isRiskyProfile ? '45' : '0', description: '', rank: '100000', abbreviation: '' },
          CashLimit: '-1',
          dateLastPayment: todayDateOnly,
          AccountType: { symbol: '05', description: 'Personal Loan', rank: '100000', abbreviation: '' },
          CreditType: { symbol: '05', description: 'Personal Loan', rank: '100000', abbreviation: '' },
          actualPaymentAmount: isRiskyProfile ? '0' : '4394',
          termMonths: '36',
          CreditLimit: '-1',
          amountPastDue: pastDuePrimary,
        },
        OpenClosed: { symbol: 'O', description: 'Open', rank: '100000', abbreviation: '' },
        settlementAmount: '-1',
        writtenOffPrincipal: '-1',
      },
    },
    {
      accountTypeAbbreviation: 'Credit Card',
      accountTypeDescription: 'Credit Card',
      accountTypeSymbol: '10',
      Tradeline: {
        DisputeFlag: { symbol: '', description: '', rank: '100000', abbreviation: '' },
        creditorName: 'HDFC BANK CARDS',
        branch: '',
        highBalance: '85000',
        dateOpened: '2024-06-15+05:30',
        dateReported: todayDateOnly,
        accountsSoldTo: '',
        bureau: 'CIBIL',
        writtenOffAmtTotal: '-1',
        PayStatus: { symbol: '00', description: '', rank: '100000', abbreviation: '' },
        currentBalance: isRiskyProfile ? '73200' : '10200',
        subscriberCode: '69080001',
        AccountDesignator: { symbol: '1', description: 'Individual', rank: '100000', abbreviation: '' },
        dateAccountStatus: todayDateOnly,
        accountNumber: `4321XXXXXX${normalizedPhone.slice(-4)}`,
        AccountCondition: { symbol: 'Active', description: 'Open', rank: '100000', abbreviation: '' },
        GrantedTrade: {
          interestRate: '0.00',
          PaymentFrequency: { symbol: '03', description: 'Monthly', rank: '100000', abbreviation: '' },
          serialNumber: '3074948662',
          PayStatusHistory: {
            endDate: '2026-01-01+05:30',
            startDate: '2026-10-01+05:30',
            MonthlyPayStatus: [
              { date: '2026-10-01+05:30', status: '0' },
              { date: '2026-09-01+05:30', status: '0' },
            ],
            status: '0,0,',
          },
          EMIAmount: '0',
          WorstPayStatus: { symbol: '0', description: '', rank: '100000', abbreviation: '' },
          CashLimit: '25000',
          dateLastPayment: todayDateOnly,
          AccountType: { symbol: '10', description: 'Credit Card', rank: '100000', abbreviation: '' },
          CreditType: { symbol: '10', description: 'Credit Card', rank: '100000', abbreviation: '' },
          actualPaymentAmount: '5000',
          termMonths: '0',
          CreditLimit: '85000',
          amountPastDue: '0',
        },
        OpenClosed: { symbol: 'O', description: 'Open', rank: '100000', abbreviation: '' },
        settlementAmount: '-1',
        writtenOffPrincipal: '-1',
      },
    },
  ];

  const factors = isRiskyProfile
    ? [
        {
          bureauCode: '45',
          Factor: { symbol: '45', description: '', rank: '100000', abbreviation: '' },
          FactorText: [
            'High credit card utilization and recent 30+ DPD overdue installment on active Personal Loan are negatively impacting the CIBIL score.',
          ],
        },
        {
          bureauCode: '12',
          Factor: { symbol: '12', description: '', rank: '100000', abbreviation: '' },
          FactorText: [
            'Multiple recent credit inquiries detected in the last 6 months.',
          ],
        },
      ]
    : [
        {
          bureauCode: '45',
          Factor: { symbol: '45', description: '', rank: '100000', abbreviation: '' },
          FactorText: [
            'Consistent on-time repayment history across active credit lines and low revolving credit utilization.',
          ],
        },
        {
          bureauCode: '00',
          Factor: { symbol: '00', description: '', rank: '100000', abbreviation: '' },
          FactorText: [
            'Balanced credit mix between installment loan and revolving credit card facilities.',
          ],
        },
      ];

  return {
    status: true,
    message: 'TranUnion Api Success',
    reference_number: referenceNumber,
    request_id: requestId,
    data: {
      txn_id: txnId,
      api_category: 'Financial Check',
      api_name: 'Bureau(B)',
      billable: false,
      message: 'Success',
      status: 1,
      result: {
        cibilData: {
          GetCustomerAssetsResponse: {
            ResponseStatus: 'Success',
            ResponseKey: `uat-sim-${borrowerKey}`,
            GetCustomerAssetsSuccess: {
              CreditSummaryData: {
                OldestCreditAccountPeriod: '34',
                Inquires: isRiskyProfile ? '8' : '2',
                OnTimePaymentHistory: onTimePaymentHistory,
                CreditCardUtilization: creditCardUtilization,
                CreditMix: '50',
              },
              Asset: {
                Status: 'Active',
                SafetyCheckFailure: false,
                CreationDate: nowIso,
                TrueLinkCreditReport: {
                  ReferenceKey: referenceNumber,
                  currentversion: '5.0',
                  Borrower: {
                    borrowerKey,
                    BorrowerName: {
                      Name: {
                        Forename: `${firstName} ${lastName}`.trim().toUpperCase(),
                      },
                    },
                    BorrowerTelephone: {
                      PhoneNumber: {
                        Number: normalizedPhone,
                      },
                    },
                    BorrowerAddress: {
                      CreditAddress: {
                        StreetAddress: address || 'Verified Applicant Address',
                        PostalCode: '500001',
                      },
                    },
                    IdentifierPartition: {
                      Identifier: [
                        { ID: { Id: borrowerKey, IdentifierName: 'SocialId' } },
                        { ID: { Id: normalizedPan, IdentifierName: 'TaxId' } },
                      ],
                    },
                  },
                  CreditScore: {
                    CreditScoreModel: { symbol: 'CIBILTUSC3' },
                    CreditScoreFactor: factors,
                    riskScore: String(riskScore),
                    populationRank,
                    scoreName: 'CIBILTransUnionScore3',
                  },
                  SafetyCheckPassed: true,
                  DeceasedIndicator: false,
                  FraudIndicator: false,
                  TradeLinePartition: tradelines,
                  InquiryPartition: [
                    {
                      Inquiry: {
                        amount: '50000',
                        inquiryType: '05',
                        subscriberName: 'STATE BANK',
                        enqControlNum: '10223887377',
                        inquiryDate: '2026-08-17+05:30',
                      },
                    },
                    {
                      Inquiry: {
                        amount: '100000',
                        inquiryType: '10',
                        subscriberName: 'BAJAJ FINANCE',
                        enqControlNum: '9497733463',
                        inquiryDate: '2026-05-21+05:30',
                      },
                    },
                  ],
                },
              },
            },
          },
        },
        datetime: new Date().toISOString().replace('T', ' ').slice(0, 26),
      },
    },
  };
}

/**
 * Normalizes both Satmat Live API and Test Case TransUnion CIBIL responses
 * into a clean structured report object for storage & Admin Panel rendering.
 */
function parseTransUnionCibilReport(apiResponse, meta = {}) {
  const root = apiResponse?.data?.result?.cibilData?.GetCustomerAssetsResponse?.GetCustomerAssetsSuccess
    || apiResponse?.result?.cibilData?.GetCustomerAssetsResponse?.GetCustomerAssetsSuccess
    || {};

  const summary = root.CreditSummaryData || {};
  const report = root.Asset?.TrueLinkCreditReport || {};
  const scoreObj = report.CreditScore || {};
  const scoreValue = Number(scoreObj.riskScore || 0);

  const factors = Array.isArray(scoreObj.CreditScoreFactor)
    ? scoreObj.CreditScoreFactor.flatMap((f) => (Array.isArray(f.FactorText) ? f.FactorText : []))
        .map((txt) => String(txt || '').trim())
        .filter(Boolean)
    : [];

  const rawTradelines = Array.isArray(report.TradeLinePartition) ? report.TradeLinePartition : [];
  const tradelines = rawTradelines.map((item, idx) => {
    const t = item.Tradeline || item || {};
    const gt = t.GrantedTrade || {};
    const pastDue = Number(gt.amountPastDue || 0);
    const currentBalance = Number(t.currentBalance || 0);
    const sanctionedOrHigh = Number(t.highBalance || gt.CreditLimit || 0);
    const emiAmount = Number(gt.EMIAmount || 0);
    const monthlyStatuses = Array.isArray(gt.PayStatusHistory?.MonthlyPayStatus)
      ? gt.PayStatusHistory.MonthlyPayStatus.map((m) => ({
          date: m.date,
          status: m.status,
        }))
      : [];

    const openSymbol = t.OpenClosed?.symbol || '';
    const statusLabel = openSymbol === 'C' ? 'Closed' : 'Active';

    return {
      id: `tl_${idx + 1}`,
      creditorName: t.creditorName || 'Unknown Lender',
      accountType: item.accountTypeDescription || gt.AccountType?.description || item.accountTypeAbbreviation || `Type ${item.accountTypeSymbol || '05'}`,
      accountNumber: t.accountNumber || 'XXXX',
      status: statusLabel,
      sanctionedAmount: sanctionedOrHigh,
      currentBalance,
      emiAmount,
      amountPastDue: pastDue,
      interestRate: gt.interestRate && gt.interestRate !== '-1.00' ? `${gt.interestRate}%` : 'N/A',
      dateOpened: t.dateOpened ? String(t.dateOpened).slice(0, 10) : '',
      dateReported: t.dateReported ? String(t.dateReported).slice(0, 10) : '',
      paymentHistory: monthlyStatuses,
    };
  });

  const rawInquiries = Array.isArray(report.InquiryPartition) ? report.InquiryPartition : [];
  const inquiries = rawInquiries.map((item, idx) => {
    const inq = item.Inquiry || item || {};
    return {
      id: `inq_${idx + 1}`,
      lenderName: inq.subscriberName || 'Financial Institution',
      amount: Number(inq.amount || 0),
      inquiryDate: inq.inquiryDate ? String(inq.inquiryDate).slice(0, 10) : '',
      controlNumber: inq.enqControlNum || '',
    };
  });

  const totalCurrentBalance = tradelines.reduce((sum, t) => sum + (t.currentBalance || 0), 0);
  const totalOverdueAmount = tradelines.reduce((sum, t) => sum + (t.amountPastDue || 0), 0);
  const activeAccountsCount = tradelines.filter((t) => t.status === 'Active').length;
  const overdueAccountsCount = tradelines.filter((t) => (t.amountPastDue || 0) > 0).length;

  return {
    provider: 'Satmat TransUnion CIBIL',
    mode: meta.mode || 'test',
    referenceNumber: apiResponse?.reference_number || meta.referenceNumber,
    requestId: apiResponse?.request_id || '',
    txnId: apiResponse?.data?.txn_id || '',
    score: scoreValue,
    scoreBand: getScoreBand(scoreValue),
    scoreName: scoreObj.scoreName || 'CIBILTransUnionScore3',
    populationRank: scoreObj.populationRank || '',
    borrowerName: report.Borrower?.BorrowerName?.Name?.Forename || meta.fullName || '',
    pan: meta.pan || '',
    mobile: meta.mobileNo || '',
    fetchedAt: new Date().toISOString(),
    summary: {
      onTimePaymentHistory: summary.OnTimePaymentHistory ? `${summary.OnTimePaymentHistory}%` : 'N/A',
      creditCardUtilization: summary.CreditCardUtilization ? `${summary.CreditCardUtilization}%` : 'N/A',
      creditMix: summary.CreditMix ? `${summary.CreditMix}%` : 'N/A',
      oldestAccountMonths: summary.OldestCreditAccountPeriod || '0',
      totalInquiries: Number(summary.Inquires || inquiries.length || 0),
      activeAccountsCount,
      totalAccountsCount: tradelines.length,
      overdueAccountsCount,
      totalCurrentBalance,
      totalOverdueAmount,
    },
    scoreFactors: factors,
    tradelines,
    inquiries,
    rawResponse: apiResponse,
  };
}

/**
 * Fetches TransUnion CIBIL report either from Satmat Test Case simulator
 * or Satmat Live/UAT endpoint when SATMAT_MODE=live.
 */
async function fetchTransUnionCibilReport({
  fullName,
  firstName,
  lastName,
  mobileNo,
  pan,
  address,
  customerConsent,
  referenceNumber,
}) {
  const mode = (process.env.SATMAT_MODE || 'test').toLowerCase() === 'live' ? 'live' : 'test';
  const resolvedNames =
    firstName && lastName
      ? { firstName: firstName.trim(), lastName: lastName.trim() }
      : splitFullName(fullName);

  const refNum = referenceNumber || generateUniqueReferenceNumber();
  const cleanPhone = String(mobileNo || '').replace(/\D/g, '').slice(-10);
  const cleanPan = String(pan || '').trim().toUpperCase();
  const consent = customerConsent || DEFAULT_CONSENT_TEXT;

  if (mode === 'test') {
    const raw = buildTestTransUnionResponse({
      referenceNumber: refNum,
      mobileNo: cleanPhone,
      firstName: resolvedNames.firstName,
      lastName: resolvedNames.lastName,
      pan: cleanPan,
      address,
    });
    return parseTransUnionCibilReport(raw, {
      mode: 'test',
      referenceNumber: refNum,
      fullName: `${resolvedNames.firstName} ${resolvedNames.lastName}`.trim(),
      pan: cleanPan,
      mobileNo: cleanPhone,
    });
  }

  // LIVE / UAT API INTEGRATION (Satmat Section #14)
  const baseUrl = (process.env.SATMAT_BASE_URL || 'https://satmatapi.com/public/uat_verify_v2').replace(/\/$/, '');
  const endpointPath = process.env.SATMAT_TRANSUNION_ENDPOINT || '/uat-credit-report-transunion-api';
  const memberId = process.env.SATMAT_MEMBER_ID;
  const memberPassword = process.env.SATMAT_MEMBER_PASSWORD;

  if (!memberId || !memberPassword) {
    throw new Error('Satmat API credentials (SATMAT_MEMBER_ID / SATMAT_MEMBER_PASSWORD) are not configured on the server.');
  }

  const payload = {
    member_id: memberId,
    member_password: memberPassword,
    reference_number: refNum,
    mobile_no: cleanPhone,
    first_name: resolvedNames.firstName,
    last_name: resolvedNames.lastName,
    pan: cleanPan,
    customer_consent: consent,
  };

  const response = await fetch(`${baseUrl}${endpointPath}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const responseData = await response.json().catch(() => ({}));

  if (!response.ok || responseData.status === false) {
    const errMsg =
      responseData?.data?.message ||
      responseData?.message ||
      `Satmat CIBIL API failed with HTTP ${response.status}`;
    const isNoRecord =
      responseData?.data?.code === 7 ||
      responseData?.data?.result_code === 103 ||
      /no\s*(bureau\s*)?record\s*found/i.test(String(errMsg));
    const err = new Error(errMsg);
    err.status = response.status;
    err.isNoRecord = isNoRecord;
    err.satmatResponse = responseData;
    throw err;
  }

  return parseTransUnionCibilReport(responseData, {
    mode: 'live',
    referenceNumber: refNum,
    fullName: `${resolvedNames.firstName} ${resolvedNames.lastName}`.trim(),
    pan: cleanPan,
    mobileNo: cleanPhone,
  });
}

module.exports = {
  DEFAULT_CONSENT_TEXT,
  getScoreBand,
  generateUniqueReferenceNumber,
  parseTransUnionCibilReport,
  fetchTransUnionCibilReport,
};
