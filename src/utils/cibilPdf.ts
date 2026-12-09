import { jsPDF } from 'jspdf';
import { CardRequest, CibilReport } from '../core/types';
import { formatDateTimeIST } from '../core/formatters';

function formatRs(amount?: number): string {
  const num = Number(amount || 0);
  return `Rs. ${num.toLocaleString('en-IN')}`;
}

function buildCibilPdfDocument(request: CardRequest, report: CibilReport): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 0;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 16) {
      doc.addPage();
      y = 16;
    }
  };

  // Top Header Bar
  doc.setFillColor(20, 20, 24);
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 30, pageWidth, 1.5, 'F');

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('AKR CREDIT CAPITAL', margin, 13);

  doc.setTextColor(220, 220, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`CONFIDENTIAL CREDIT BUREAU REPORT (${String(report.provider || 'CRIF / CIBIL').toUpperCase()})`, margin, 20);

  const modeLabel = report.mode === 'live' ? 'LIVE SATMAT BUREAU' : 'SATMAT PDF v7.2 TEST CASE';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(212, 175, 55);
  doc.text(modeLabel, pageWidth - margin, 13, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(180, 180, 190);
  doc.text(`App Ref: ${request.referenceNumber}`, pageWidth - margin, 19, { align: 'right' });
  doc.text(`Generated: ${formatDateTimeIST(report.fetchedAt)}`, pageWidth - margin, 24.5, { align: 'right' });

  y = 40;

  // Section 1: Applicant & KYC Details
  doc.setFillColor(246, 247, 250);
  doc.setDrawColor(220, 224, 230);
  doc.roundedRect(margin, y, contentWidth, 32, 2, 2, 'FD');

  doc.setTextColor(30, 35, 45);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('APPLICANT & KYC SUMMARY', margin + 4, y + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(60, 65, 75);

  const col2X = margin + contentWidth / 2 + 2;
  doc.text(`Applicant Name: ${request.fullName}`, margin + 4, y + 13);
  doc.text(`Mobile Number: ${request.phone}`, margin + 4, y + 18.5);
  doc.text(`Card Requested: ${request.cardTypeName}`, margin + 4, y + 24);
  doc.text(
    `Declared Income: ${request.monthlyIncome ? `${formatRs(request.monthlyIncome)} / month` : 'Not specified'}`,
    margin + 4,
    y + 29.5
  );

  doc.text(`PAN Number: ${request.panNumber}`, col2X, y + 13);
  doc.text(`Aadhaar: ${request.aadharNumber}${request.dateOfBirth ? `  |  DOB: ${request.dateOfBirth}` : ''}`, col2X, y + 18.5);
  doc.text(`Bureau Ref: ${report.referenceNumber || 'N/A'}`, col2X, y + 24);
  const addrLines = doc.splitTextToSize(`Address: ${request.address || 'N/A'}`, contentWidth / 2 - 6);
  doc.text(addrLines[0] || '', col2X, y + 29.5);

  y += 38;

  // Section 2: CIBIL Score & Underwriting Verdict Box
  const score = Number(report.score || 0);
  const totalMonthlyEmi = (report.tradelines || []).reduce((acc, t) => acc + (t.emiAmount || 0), 0);
  const foirPct =
    request.monthlyIncome && request.monthlyIncome > 0
      ? Math.round((totalMonthlyEmi / request.monthlyIncome) * 100)
      : null;

  const isLowRisk = score >= 730 && (report.summary?.totalOverdueAmount || 0) === 0;
  const isHighRisk = score < 650 || (report.summary?.totalOverdueAmount || 0) > 0;
  const verdictText = isHighRisk
    ? 'HIGH RISK - Overdue or low score detected. Manual scrutiny recommended.'
    : isLowRisk
      ? 'LOW RISK - Strong repayment profile. Recommended for approval.'
      : 'MODERATE RISK - Standard verification advised before limit assignment.';

  doc.setFillColor(isHighRisk ? 254 : isLowRisk ? 240 : 255, isHighRisk ? 242 : isLowRisk ? 253 : 251, isHighRisk ? 242 : isLowRisk ? 244 : 235);
  doc.setDrawColor(isHighRisk ? 220 : isLowRisk ? 34 : 217, isHighRisk ? 38 : isLowRisk ? 197 : 119, isHighRisk ? 38 : isLowRisk ? 94 : 6);
  doc.roundedRect(margin, y, contentWidth, 26, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(isHighRisk ? 185 : isLowRisk ? 21 : 180, isHighRisk ? 28 : isLowRisk ? 128 : 83, isHighRisk ? 28 : isLowRisk ? 61 : 9);
  doc.text(`${score} / 900`, margin + 5, y + 13);

  doc.setFontSize(9);
  doc.text(`${(report.scoreBand || 'Checked').toUpperCase()}  (${report.scoreName || 'CIBILTransUnionScore3'})`, margin + 5, y + 20);

  doc.setTextColor(40, 45, 55);
  doc.setFontSize(8.5);
  doc.text('Underwriting Assessment:', margin + 68, y + 8);
  doc.setFont('helvetica', 'normal');
  const verdictLines = doc.splitTextToSize(verdictText, contentWidth - 72);
  doc.text(verdictLines, margin + 68, y + 13.5);
  doc.text(
    `Total Existing Monthly EMIs: ${formatRs(totalMonthlyEmi)}${foirPct !== null ? `  |  EMI-to-Income (FOIR): ${foirPct}%` : ''}`,
    margin + 68,
    y + 22
  );

  y += 32;

  // Section 3: Portfolio Summary Metrics
  ensureSpace(34);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(25, 30, 40);
  doc.text('PORTFOLIO & REPAYMENT SUMMARY', margin, y);
  y += 3.5;

  const metrics: Array<[string, string]> = [
    ['On-Time Payment History', report.summary?.onTimePaymentHistory || 'N/A'],
    ['Credit Card Utilization', report.summary?.creditCardUtilization || 'N/A'],
    ['Active / Total Accounts', `${report.summary?.activeAccountsCount ?? 0} / ${report.summary?.totalAccountsCount ?? 0}`],
    ['Overdue Accounts', String(report.summary?.overdueAccountsCount ?? 0)],
    ['Total Current Balance', formatRs(report.summary?.totalCurrentBalance || 0)],
    ['Total Overdue Amount', formatRs(report.summary?.totalOverdueAmount || 0)],
    ['Oldest Account Age', `${report.summary?.oldestAccountMonths || 0} Months`],
    ['Recent Inquiries', String(report.summary?.totalInquiries ?? 0)],
  ];

  const boxW = contentWidth / 4;
  metrics.forEach(([label, val], idx) => {
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    const bx = margin + col * boxW;
    const by = y + row * 13;
    doc.setFillColor(250, 250, 252);
    doc.setDrawColor(225, 228, 234);
    doc.rect(bx, by, boxW - 1.5, 11.5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(110, 115, 125);
    doc.text(label.toUpperCase(), bx + 2.5, by + 4);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(25, 30, 40);
    doc.text(val, bx + 2.5, by + 9.2);
  });

  y += 31;

  // Section 4: Key Score Factors
  if (Array.isArray(report.scoreFactors) && report.scoreFactors.length > 0) {
    ensureSpace(24);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(25, 30, 40);
    doc.text('KEY BUREAU SCORE FACTORS', margin, y);
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(55, 60, 70);
    report.scoreFactors.forEach((factor) => {
      const lines = doc.splitTextToSize(`• ${factor}`, contentWidth - 4);
      ensureSpace(lines.length * 4.2 + 2);
      doc.text(lines, margin + 2, y);
      y += lines.length * 4.2 + 1.5;
    });
    y += 3;
  }

  // Section 5: Tradelines Table
  ensureSpace(26);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(25, 30, 40);
  doc.text(`CREDIT ACCOUNTS & REPAYMENT HISTORY (${report.tradelines?.length || 0})`, margin, y);
  y += 4;

  // Table header
  doc.setFillColor(30, 32, 38);
  doc.rect(margin, y, contentWidth, 7, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('INSTITUTION / ACCOUNT', margin + 2, y + 4.8);
  doc.text('TYPE', margin + 58, y + 4.8);
  doc.text('SANCTIONED', margin + 84, y + 4.8);
  doc.text('BALANCE', margin + 110, y + 4.8);
  doc.text('EMI', margin + 134, y + 4.8);
  doc.text('PAST DUE', margin + 153, y + 4.8);
  doc.text('DPD', margin + 173, y + 4.8);
  y += 7;

  (report.tradelines || []).forEach((tl, idx) => {
    ensureSpace(12);
    doc.setFillColor(idx % 2 === 0 ? 255 : 247, idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 251);
    doc.setDrawColor(230, 232, 236);
    doc.rect(margin, y, contentWidth, 10.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(25, 30, 40);
    doc.text(String(tl.creditorName || '').slice(0, 26), margin + 2, y + 4.3);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 105, 115);
    doc.text(`${tl.accountNumber} (${tl.status})`, margin + 2, y + 8.5);

    doc.setFontSize(7.5);
    doc.setTextColor(40, 45, 55);
    doc.text(String(tl.accountType || '').slice(0, 15), margin + 58, y + 6);
    doc.text(formatRs(tl.sanctionedAmount), margin + 84, y + 6);
    doc.text(formatRs(tl.currentBalance), margin + 110, y + 6);
    doc.text(tl.emiAmount ? formatRs(tl.emiAmount) : '-', margin + 134, y + 6);

    if (tl.amountPastDue > 0) {
      doc.setTextColor(185, 28, 28);
      doc.setFont('helvetica', 'bold');
    } else {
      doc.setTextColor(21, 128, 61);
    }
    doc.text(formatRs(tl.amountPastDue), margin + 153, y + 6);

    const dpdStr = (tl.paymentHistory || [])
      .slice(0, 3)
      .map((m) => (Number(m.status) > 0 ? `${m.status}d` : '000'))
      .join(' ');
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(60, 65, 75);
    doc.text(dpdStr || '000', margin + 173, y + 6);

    y += 10.5;
  });

  y += 6;

  // Section 6: Inquiries
  if (Array.isArray(report.inquiries) && report.inquiries.length > 0) {
    ensureSpace(22);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(25, 30, 40);
    doc.text(`RECENT CREDIT INQUIRIES (${report.inquiries.length})`, margin, y);
    y += 4;

    report.inquiries.forEach((inq, idx) => {
      ensureSpace(9);
      doc.setFillColor(idx % 2 === 0 ? 250 : 244, idx % 2 === 0 ? 250 : 246, idx % 2 === 0 ? 252 : 249);
      doc.setDrawColor(230, 232, 236);
      doc.rect(margin, y, contentWidth, 8, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(30, 35, 45);
      doc.text(inq.lenderName || 'Financial Institution', margin + 2, y + 5.2);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(80, 85, 95);
      doc.text(`Date: ${inq.inquiryDate || 'Recent'}  |  Control #: ${inq.controlNumber || 'N/A'}`, margin + 65, y + 5.2);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 35, 45);
      doc.text(formatRs(inq.amount), pageWidth - margin - 2, y + 5.2, { align: 'right' });
      y += 8;
    });
    y += 6;
  }

  // Consent & Audit Footer
  ensureSpace(18);
  doc.setDrawColor(220, 224, 230);
  doc.line(margin, y, pageWidth - margin, y);
  y += 4.5;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 105, 115);
  const consentLines = doc.splitTextToSize(
    `Borrower Authorization: "${request.customerConsent || 'Authorized for credit report verification'}"`,
    contentWidth
  );
  doc.text(consentLines, margin, y);
  y += consentLines.length * 3.8 + 2;
  doc.setFont('helvetica', 'normal');
  doc.text(
    'Strictly Confidential — For AKR Credit Capital Internal Admin Underwriting Use Only.',
    margin,
    y
  );

  return doc;
}

export function openCibilReportPdf(request: CardRequest, report: CibilReport): void {
  const doc = buildCibilPdfDocument(request, report);
  const blobUrl = doc.output('bloburl');
  const win = window.open(blobUrl, '_blank', 'noopener,noreferrer');
  if (!win) {
    // Fallback if browser blocks popups
    doc.save(`AKR_CIBIL_${request.referenceNumber}_${request.panNumber}.pdf`);
  }
}

export function downloadCibilReportPdf(request: CardRequest, report: CibilReport): void {
  const doc = buildCibilPdfDocument(request, report);
  doc.save(`AKR_CIBIL_${request.referenceNumber}_${request.panNumber}.pdf`);
}
