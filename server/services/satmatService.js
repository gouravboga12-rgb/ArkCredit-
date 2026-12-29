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

function generateUniqueReferenceNumber(prefix = 'AKRCRIF') {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}_${Date.now()}_${rand}`;
}

function parseLeadingNumber(val) {
  if (val === null || val === undefined) return 0;
  const match = String(val).replace(/,/g, '').match(/\d+(\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

/**
 * Normalizes date strings to YYYY-MM-DD (or returns as-is if already formatted).
 */
function normalizeDateInput(dob) {
  const raw = String(dob || '').trim();
  if (!raw) return '1995-01-01';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const dmy = raw.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return raw;
}

/**
 * Deterministic test-case simulator for TransUnion CIBIL (#14).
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
    riskScore = 695 + (hash[0] % 135);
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
        creditorName: 'STATE BANK OF INDIA',
        highBalance: '150000',
        dateOpened: '2025-01-05+05:30',
        dateReported: todayDateOnly,
        currentBalance: isRiskyProfile ? '118500' : '59384',
        accountNumber: `TYG9789${normalizedPhone.slice(-4)}`,
        GrantedTrade: {
          interestRate: '11.50',
          PayStatusHistory: {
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
          },
          EMIAmount: '4394',
          AccountType: { symbol: '05', description: 'Personal Loan' },
          CreditLimit: '-1',
          amountPastDue: pastDuePrimary,
        },
        OpenClosed: { symbol: 'O', description: 'Open' },
      },
    },
    {
      accountTypeAbbreviation: 'Credit Card',
      accountTypeDescription: 'Credit Card',
      accountTypeSymbol: '10',
      Tradeline: {
        creditorName: 'HDFC BANK CARDS',
        highBalance: '85000',
        dateOpened: '2024-06-15+05:30',
        dateReported: todayDateOnly,
        currentBalance: isRiskyProfile ? '73200' : '10200',
        accountNumber: `4321XXXXXX${normalizedPhone.slice(-4)}`,
        GrantedTrade: {
          interestRate: '0.00',
          PayStatusHistory: {
            MonthlyPayStatus: [
              { date: '2026-10-01+05:30', status: '0' },
              { date: '2026-09-01+05:30', status: '0' },
            ],
          },
          EMIAmount: '0',
          AccountType: { symbol: '10', description: 'Credit Card' },
          CreditLimit: '85000',
          amountPastDue: '0',
        },
        OpenClosed: { symbol: 'O', description: 'Open' },
      },
    },
  ];

  const factors = isRiskyProfile
    ? [
        {
          bureauCode: '45',
          FactorText: [
            'High credit card utilization and recent 30+ DPD overdue installment on active Personal Loan are negatively impacting the CIBIL score.',
          ],
        },
      ]
    : [
        {
          bureauCode: '45',
          FactorText: [
            'Consistent on-time repayment history across active credit lines and low revolving credit utilization.',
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
                CreationDate: nowIso,
                TrueLinkCreditReport: {
                  ReferenceKey: referenceNumber,
                  Borrower: {
                    borrowerKey,
                    BorrowerName: { Name: { Forename: `${firstName} ${lastName}`.trim().toUpperCase() } },
                    BorrowerTelephone: { PhoneNumber: { Number: normalizedPhone } },
                    BorrowerAddress: { CreditAddress: { StreetAddress: address || 'Verified Applicant Address' } },
                    IdentifierPartition: { Identifier: [{ ID: { Id: normalizedPan, IdentifierName: 'TaxId' } }] },
                  },
                  CreditScore: {
                    CreditScoreFactor: factors,
                    riskScore: String(riskScore),
                    populationRank,
                    scoreName: 'CIBILTransUnionScore3',
                  },
                  TradeLinePartition: tradelines,
                  InquiryPartition: [
                    { Inquiry: { amount: '50000', subscriberName: 'STATE BANK', enqControlNum: '10223887377', inquiryDate: '2026-08-17+05:30' } },
                    { Inquiry: { amount: '100000', subscriberName: 'BAJAJ FINANCE', enqControlNum: '9497733463', inquiryDate: '2026-05-21+05:30' } },
                  ],
                },
              },
            },
          },
        },
      },
    },
  };
}

/**
 * Deterministic test-case simulator for CRIF High Mark (#15).
 */
function buildTestCrifResponse({
  referenceNumber,
  mobileNo,
  firstName,
  lastName,
  pan,
  dateOfBirth,
  address,
}) {
  const normalizedPan = String(pan || 'ABCDE1234F').toUpperCase();
  const normalizedPhone = String(mobileNo || '9876543210').replace(/\D/g, '').slice(-10);
  const fullName = `${firstName} ${lastName}`.trim();

  let scoreValue = 746;
  let isRisky = false;
  if (normalizedPan.startsWith('LOW') || normalizedPan.endsWith('9Z')) {
    scoreValue = 618;
    isRisky = true;
  } else {
    const hash = crypto.createHash('sha256').update(`CRIF:${normalizedPan}:${normalizedPhone}`).digest();
    scoreValue = 695 + (hash[0] % 130);
  }

  return {
    status: true,
    message: 'Crif Credit Analytics Success',
    reference_number: referenceNumber,
    data: {
      http_response_code: 200,
      result_code: 101,
      message: 'success',
      result: {
        result_json: {
          credit_report: {
            customer_identity: {
              name: fullName,
              dob: normalizeDateInput(dateOfBirth),
              pan: normalizedPan,
              address: address || '',
              phone: normalizedPhone,
            },
            account_summary: {
              derived_attributes: {
                inquiries_in_last_six_months: isRisky ? '5' : '1',
                length_of_credit_history_year: '2',
                length_of_credit_history_month: '6',
                new_accounts_in_last_six_months: isRisky ? '2' : '0',
                new_delinq_account_in_last_six_months: isRisky ? '1' : '0',
              },
              primary_accounts_summary: {
                primary_number_of_accounts: '2',
                primary_active_number_of_accounts: '2',
                primary_overdue_number_of_accounts: isRisky ? '1' : '0',
                primary_current_balance: isRisky ? '142500' : '48900',
                primary_sanctioned_amount: '185000',
                primary_disbursed_amount: '185000',
              },
              secondary_accounts_summary: {
                secondary_number_of_accounts: '0',
                secondary_active_number_of_accounts: '0',
                secondary_overdue_number_of_accounts: '0',
                secondary_current_balance: '0',
              },
            },
            employment_details: {
              acct_type: 'Personal Loan',
              date_reported: new Date().toISOString().slice(0, 10),
              occupation: 'SALARIED',
            },
            response: [
              {
                acct_number: `CRIF8821${normalizedPhone.slice(-4)}`,
                credit_guarantor: 'NORTHERN ARC CAPITAL LIMITED',
                credit_grantor_type: 'NBF',
                acct_type: 'Personal Loan',
                date_reported: '2026-11-15',
                account_status: 'Active',
                disbursed_amt: '100000',
                disbursed_dt: '2025-03-10',
                last_payment_date: '2026-11-05',
                installment_amt: '4250/Monthly/Monthly',
                overdue_amt: isRisky ? '12500' : '0',
                write_off_amt: '0',
                current_bal: isRisky ? '82500' : '38900',
                combined_payment_history: isRisky
                  ? 'Nov:2026,045/XXX|Oct:2026,030/XXX|Sep:2026,015/XXX|Aug:2026,000/XXX|'
                  : 'Nov:2026,000/XXX|Oct:2026,000/XXX|Sep:2026,000/XXX|Aug:2026,000/XXX|',
                repayment_tenure: '24',
                interest_rate: '22.0',
              },
              {
                acct_number: `CDL5520${normalizedPhone.slice(-4)}`,
                credit_guarantor: 'BAJAJ FINANCE LTD',
                credit_grantor_type: 'NBF',
                acct_type: 'Consumer Loan',
                date_reported: '2026-11-10',
                account_status: 'Active',
                disbursed_amt: '85000',
                disbursed_dt: '2025-09-01',
                last_payment_date: '2026-11-02',
                installment_amt: '3100/Monthly/Monthly',
                overdue_amt: '0',
                write_off_amt: '0',
                current_bal: isRisky ? '60000' : '10000',
                combined_payment_history: 'Nov:2026,000/XXX|Oct:2026,000/XXX|Sep:2026,000/XXX|Aug:2026,000/XXX|',
                repayment_tenure: '12',
                interest_rate: '14.0',
              },
            ],
            inquiry_history: {
              history: [
                {
                  member_name: 'LNT FINANCE',
                  purpose: 'Consumer Loan',
                  amount: '50000',
                  inquiry_date: '15-10-2026',
                },
              ],
            },
            trends: {
              name: 'SCORE-HISTORY',
              dates: '30-09-2026|30-06-2026|31-03-2026|31-12-2025',
              values: isRisky ? '618|635|660|680' : `${scoreValue}|${scoreValue - 10}|${scoreValue - 18}|${scoreValue - 25}`,
            },
            scores: {
              score_type: 'PERFORM CONSUMER 2.2',
              score_value: String(scoreValue),
              score_factors: isRisky ? 'SF03|SF11|SF33|' : 'SF01|SF04|',
            },
          },
        },
      },
    },
  };
}

/**
 * Normalizes Satmat TransUnion CIBIL (#14) responses.
 */
function parseTransUnionCibilReport(apiResponse, meta = {}) {
  const root =
    apiResponse?.data?.result?.cibilData?.GetCustomerAssetsResponse?.GetCustomerAssetsSuccess ||
    apiResponse?.result?.cibilData?.GetCustomerAssetsResponse?.GetCustomerAssetsSuccess ||
    {};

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
      accountType:
        item.accountTypeDescription ||
        gt.AccountType?.description ||
        item.accountTypeAbbreviation ||
        `Type ${item.accountTypeSymbol || '05'}`,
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
 * Normalizes Satmat CRIF High Mark (#15) responses into the unified Admin CIBIL Report shape.
 */
function parseCrifCreditReport(apiResponse, meta = {}) {
  const cr =
    apiResponse?.data?.result?.result_json?.credit_report ||
    apiResponse?.result?.result_json?.credit_report ||
    apiResponse?.credit_report ||
    {};

  const identity = cr.customer_identity || {};
  const accSummary = cr.account_summary || {};
  const derived = accSummary.derived_attributes || {};
  const primary = accSummary.primary_accounts_summary || {};
  const secondary = accSummary.secondary_accounts_summary || {};

  const scoreRaw = Array.isArray(cr.scores) ? cr.scores[0] : cr.scores || {};
  const scoreValue = parseLeadingNumber(scoreRaw?.score_value);

  const rawFactors = String(scoreRaw?.score_factors || '')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);

  const rawTradelines = Array.isArray(cr.response) ? cr.response : [];
  const tradelines = rawTradelines.map((item, idx) => {
    const historyTokens = String(item.combined_payment_history || '')
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6)
      .map((token) => {
        const [datePart, rest] = token.split(',');
        const dpdRaw = String(rest || '').split('/')[0] || '000';
        const dpdNum = /^\d+$/.test(dpdRaw) ? String(Number(dpdRaw)) : dpdRaw;
        return {
          date: datePart ? datePart.replace(':', ' ') : '',
          status: dpdNum,
        };
      });

    return {
      id: `crif_tl_${idx + 1}`,
      creditorName: item.credit_guarantor || 'Financial Institution',
      accountType: item.acct_type || 'Credit Account',
      accountNumber: item.acct_number || 'XXXX',
      status: item.account_status || 'Active',
      sanctionedAmount: parseLeadingNumber(item.disbursed_amt || item.credit_limit),
      currentBalance: parseLeadingNumber(item.current_bal),
      emiAmount: parseLeadingNumber(item.installment_amt),
      amountPastDue: parseLeadingNumber(item.overdue_amt),
      interestRate: item.interest_rate ? `${item.interest_rate}%` : 'N/A',
      dateOpened: item.disbursed_dt || '',
      dateReported: item.date_reported || '',
      paymentHistory: historyTokens,
    };
  });

  const rawInquiries = Array.isArray(cr.inquiry_history?.history) ? cr.inquiry_history.history : [];
  const inquiries = rawInquiries.map((inq, idx) => ({
    id: `crif_inq_${idx + 1}`,
    lenderName: inq.member_name || 'Financial Institution',
    amount: parseLeadingNumber(inq.amount),
    inquiryDate: inq.inquiry_date || '',
    controlNumber: inq.purpose || 'Inquiry',
  }));

  const historyYears = parseLeadingNumber(derived.length_of_credit_history_year);
  const historyMonths = parseLeadingNumber(derived.length_of_credit_history_month);
  const totalHistoryMonths = historyYears * 12 + historyMonths;

  const totalAccountsCount =
    parseLeadingNumber(primary.primary_number_of_accounts) +
    parseLeadingNumber(secondary.secondary_number_of_accounts) || tradelines.length;
  const activeAccountsCount =
    parseLeadingNumber(primary.primary_active_number_of_accounts) +
    parseLeadingNumber(secondary.secondary_active_number_of_accounts) ||
    tradelines.filter((t) => String(t.status).toLowerCase() === 'active').length;
  const overdueAccountsCount =
    parseLeadingNumber(primary.primary_overdue_number_of_accounts) +
    parseLeadingNumber(secondary.secondary_overdue_number_of_accounts) ||
    tradelines.filter((t) => t.amountPastDue > 0).length;

  const totalCurrentBalance =
    parseLeadingNumber(primary.primary_current_balance) + parseLeadingNumber(secondary.secondary_current_balance) ||
    tradelines.reduce((sum, t) => sum + (t.currentBalance || 0), 0);
  const totalOverdueAmount = tradelines.reduce((sum, t) => sum + (t.amountPastDue || 0), 0);

  // Derive on-time percentage from combined payment history buckets across tradelines
  const allMonthBuckets = tradelines.flatMap((t) => t.paymentHistory || []);
  const onTimeCount = allMonthBuckets.filter((m) => Number(m.status) === 0 || m.status === '000').length;
  const onTimePct =
    allMonthBuckets.length > 0 ? `${Math.round((onTimeCount / allMonthBuckets.length) * 100)}%` : overdueAccountsCount === 0 ? '100%' : 'Check DPD';

  const scoreFactors = [];
  if (rawFactors.length > 0) {
    scoreFactors.push(`CRIF Score Factors: ${rawFactors.join(', ')}`);
  }
  if (parseLeadingNumber(derived.new_delinq_account_in_last_six_months) > 0) {
    scoreFactors.push(`${derived.new_delinq_account_in_last_six_months} newly delinquent account(s) reported in last 6 months.`);
  }
  if (cr.employment_details?.occupation) {
    scoreFactors.push(`Reported Occupation: ${cr.employment_details.occupation}`);
  }
  if (cr.trends?.values) {
    scoreFactors.push(`Recent CRIF Score Trend: ${cr.trends.values.split('|').filter(Boolean).slice(0, 4).join(' → ')}`);
  }

  return {
    provider: 'Satmat CRIF High Mark',
    mode: meta.mode || 'test',
    referenceNumber: apiResponse?.reference_number || meta.referenceNumber,
    requestId: apiResponse?.request_id || '',
    txnId: '',
    score: scoreValue,
    scoreBand: getScoreBand(scoreValue),
    scoreName: scoreRaw?.score_type || 'PERFORM CONSUMER 2.2',
    populationRank: '',
    borrowerName: identity.name || meta.fullName || '',
    pan: identity.pan || meta.pan || '',
    mobile: identity.phone || meta.mobileNo || '',
    fetchedAt: new Date().toISOString(),
    summary: {
      onTimePaymentHistory: onTimePct,
      creditCardUtilization: 'N/A',
      creditMix: cr.employment_details?.occupation || 'Retail / NBFC',
      oldestAccountMonths: String(totalHistoryMonths || 0),
      totalInquiries: parseLeadingNumber(derived.inquiries_in_last_six_months) || inquiries.length,
      activeAccountsCount,
      totalAccountsCount,
      overdueAccountsCount,
      totalCurrentBalance,
      totalOverdueAmount,
    },
    scoreFactors,
    tradelines,
    inquiries,
    rawResponse: apiResponse,
  };
}

/**
 * Fetches Credit Bureau Report (CRIF ₹18 default or TransUnion ₹55) from Satmat.
 */
async function fetchCreditReport({
  fullName,
  firstName,
  lastName,
  mobileNo,
  pan,
  dateOfBirth,
  address,
  customerConsent,
  referenceNumber,
}) {
  const mode = (process.env.SATMAT_MODE || 'test').toLowerCase() === 'live' ? 'live' : 'test';
  // Strictly CRIF High Mark only (₹18/hit)
  const selectedBureau = 'crif';

  const resolvedNames =
    firstName && lastName
      ? { firstName: firstName.trim(), lastName: lastName.trim() }
      : splitFullName(fullName);

  const refNum = referenceNumber || generateUniqueReferenceNumber(selectedBureau === 'crif' ? 'AKRCRIF' : 'AKRCIBIL');
  const cleanPhone = String(mobileNo || '').replace(/\D/g, '').slice(-10);
  const cleanPan = String(pan || '').trim().toUpperCase();
  const cleanDob = normalizeDateInput(dateOfBirth);
  const consent = customerConsent || DEFAULT_CONSENT_TEXT;

  if (mode === 'test') {
    if (selectedBureau === 'crif') {
      const raw = buildTestCrifResponse({
        referenceNumber: refNum,
        mobileNo: cleanPhone,
        firstName: resolvedNames.firstName,
        lastName: resolvedNames.lastName,
        pan: cleanPan,
        dateOfBirth: cleanDob,
        address,
      });
      return parseCrifCreditReport(raw, {
        mode: 'test',
        referenceNumber: refNum,
        fullName: `${resolvedNames.firstName} ${resolvedNames.lastName}`.trim(),
        pan: cleanPan,
        mobileNo: cleanPhone,
      });
    }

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

  // LIVE / UAT API INTEGRATION
  const baseUrl = (process.env.SATMAT_BASE_URL || 'https://satmatapi.com/public/apiPrdtSg').replace(/\/$/, '');
  const endpointPath =
    selectedBureau === 'crif'
      ? process.env.SATMAT_CRIF_ENDPOINT || '/crif-credit-analysis-api'
      : process.env.SATMAT_TRANSUNION_ENDPOINT || '/transUnionApi';
  const memberId = process.env.SATMAT_MEMBER_ID;
  const memberPassword = process.env.SATMAT_MEMBER_PASSWORD;

  if (!memberId || !memberPassword) {
    throw new Error('Satmat API credentials (SATMAT_MEMBER_ID / SATMAT_MEMBER_PASSWORD) are not configured on the server.');
  }

  const payload =
    selectedBureau === 'crif'
      ? {
          member_id: memberId,
          member_password: memberPassword,
          reference_number: refNum,
          mobile_no: cleanPhone,
          first_name: resolvedNames.firstName,
          last_name: resolvedNames.lastName,
          pan: cleanPan,
          date_of_birth: cleanDob,
          customer_consent: consent,
        }
      : {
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

  const resultCode = Number(responseData?.data?.result_code);
  const isNoRecordPayload =
    responseData?.data?.code === 7 ||
    resultCode === 103 ||
    resultCode === 102 ||
    /no\s*(bureau\s*)?record\s*found/i.test(String(responseData?.data?.message || responseData?.message || ''));

  if (!response.ok || responseData.status === false || isNoRecordPayload) {
    const fieldValidationErrors =
      responseData?.data && typeof responseData.data === 'object' && !responseData.data.message
        ? Object.values(responseData.data)
            .flat()
            .filter((v) => typeof v === 'string' && v.trim())
            .join(' ')
        : '';
    const errMsg =
      responseData?.data?.message ||
      (fieldValidationErrors
        ? `${responseData?.message || 'Validation Error'}: ${fieldValidationErrors}`
        : responseData?.message) ||
      `Satmat ${selectedBureau.toUpperCase()} API failed with HTTP ${response.status}`;
    const err = new Error(errMsg);
    err.status = response.status;
    err.isNoRecord = isNoRecordPayload;
    err.satmatResponse = responseData;
    throw err;
  }

  return selectedBureau === 'crif'
    ? parseCrifCreditReport(responseData, {
        mode: 'live',
        referenceNumber: refNum,
        fullName: `${resolvedNames.firstName} ${resolvedNames.lastName}`.trim(),
        pan: cleanPan,
        mobileNo: cleanPhone,
      })
    : parseTransUnionCibilReport(responseData, {
        mode: 'live',
        referenceNumber: refNum,
        fullName: `${resolvedNames.firstName} ${resolvedNames.lastName}`.trim(),
        pan: cleanPan,
        mobileNo: cleanPhone,
      });
}

// Backward-compatible alias
const fetchTransUnionCibilReport = (args) => fetchCreditReport({ ...args, bureau: args?.bureau });

module.exports = {
  DEFAULT_CONSENT_TEXT,
  getScoreBand,
  generateUniqueReferenceNumber,
  parseTransUnionCibilReport,
  parseCrifCreditReport,
  fetchCreditReport,
  fetchTransUnionCibilReport,
};
