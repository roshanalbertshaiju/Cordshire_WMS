import React from 'react';
import { COMPANY_PROFILE, type CompanyProfile } from '../../config/companyProfile';
import { QrCodeSvg } from './QrCodeSvg';

interface CompanyLetterheadProps {
  docTitleEn: string;
  docTitleAr?: string;
  docNumber: string;
  docDate: string;
  statusLabel?: string;
  qrValue?: string;
  copyLabel?: string;
  profile?: Partial<CompanyProfile>;
}

const getStatusBadgeClasses = (status?: string) => {
  const s = (status || '').toUpperCase();
  if (/(APPROVED|CLEARED|COMPLETED|VERIFIED|ISSUED|ACTIVE|FINAL)/.test(s)) {
    return 'border-emerald-600 text-emerald-700 bg-emerald-50';
  }
  if (/(EXPIRED|MISSING|REJECTED|CANCELLED|WRITE-OFF|DISPOSED)/.test(s)) {
    return 'border-rose-600 text-rose-700 bg-rose-50';
  }
  if (/(PENDING|PARTIAL|IN TRANSIT|DISPATCHED|EXPIRING|DRAFT)/.test(s)) {
    return 'border-amber-600 text-amber-700 bg-amber-50';
  }
  return 'border-slate-500 text-slate-700 bg-slate-100';
};

export const CompanyLetterhead: React.FC<CompanyLetterheadProps> = ({
  docTitleEn,
  docTitleAr,
  docNumber,
  docDate,
  statusLabel,
  qrValue,
  copyLabel = 'ORIGINAL',
  profile,
}) => {
  const brand = { ...COMPANY_PROFILE, ...profile };
  const resolvedQr = qrValue || `${brand.nameEn} | ${docNumber} | ${docDate}`;

  return (
    <div className="space-y-3 border-b-2 border-[#0f172a] pb-3.5">
      {/* Top Band: Brand + Metadata + Real QR */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          {brand.logoUrl && (
            <img
              src={brand.logoUrl}
              alt={brand.nameEn}
              className="h-12 w-auto object-contain shrink-0 rounded"
            />
          )}
          <div className="min-w-0">
            <div className="font-display font-extrabold text-[15px] leading-tight text-slate-900 tracking-tight">
              {brand.nameEn}
            </div>
            <div className="font-arabic font-bold text-[12px] text-slate-700 leading-snug">
              {brand.nameAr}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
              CR: <span className="font-mono font-semibold text-slate-700">{brand.crNumber}</span>
              {' • '}
              VAT: <span className="font-mono font-semibold text-slate-700">{brand.vatNumber}</span>
              {' • '}
              {brand.phone}
            </div>
            <div className="text-[9.5px] text-slate-500 leading-snug truncate">
              {brand.addressEn}
            </div>
          </div>
        </div>

        <div className="flex items-start gap-3 shrink-0">
          <div className="text-end font-mono space-y-1">
            <div className="flex items-center justify-end gap-1.5">
              <span className="px-1.5 py-0.5 rounded text-[8.5px] font-bold tracking-wider uppercase border border-slate-300 text-slate-600 bg-slate-50">
                {copyLabel}
              </span>
              {statusLabel && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[8.5px] font-bold tracking-wider uppercase border ${getStatusBadgeClasses(statusLabel)}`}
                >
                  {statusLabel}
                </span>
              )}
            </div>
            <div className="px-2.5 py-1 rounded bg-[#0f172a] text-white font-bold text-[11px] tracking-wide inline-block">
              {docNumber}
            </div>
            <div className="text-[10px] text-slate-600">
              Date: <span className="font-semibold text-slate-900">{docDate}</span>
            </div>
          </div>
          <QrCodeSvg value={resolvedQr} size={58} />
        </div>
      </div>

      {/* Document Title Banner */}
      <div className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-md bg-slate-100 border-s-4 border-orange-500">
        <div className="font-display font-extrabold text-[13px] tracking-wide uppercase text-slate-900">
          {docTitleEn}
        </div>
        {docTitleAr && (
          <div className="font-arabic font-bold text-[12.5px] text-slate-700" dir="rtl">
            {docTitleAr}
          </div>
        )}
      </div>
    </div>
  );
};

export default CompanyLetterhead;
