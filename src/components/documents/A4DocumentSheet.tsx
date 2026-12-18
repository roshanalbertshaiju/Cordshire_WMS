import React from 'react';
import { sarAmountInWords } from '../../lib/depreciation';
import { COMPANY_PROFILE } from '../../config/companyProfile';
import { CompanyLetterhead } from './CompanyLetterhead';

export interface A4MetaItem {
  label: string;
  value: React.ReactNode;
}

export interface A4Column {
  header: string;
  headerAr?: string;
  align?: 'start' | 'center' | 'end';
  widthClass?: string;
}

export interface A4SignatureBlock {
  role: string;
  roleAr?: string;
  name: string;
  signatureImageUrl?: string | null;
  showStamp?: boolean;
}

interface A4DocumentSheetProps {
  docTitleEn: string;
  docTitleAr: string;
  docNumber: string;
  docDate: string;
  statusLabel?: string;
  qrValue?: string;
  copyLabel?: string;
  orientation?: 'portrait' | 'landscape';
  meta: A4MetaItem[];
  columns: A4Column[];
  rows: React.ReactNode[][];
  showRowNumbers?: boolean;
  subtotalSar?: number;
  includeVat?: boolean;
  signatureImageUrl?: string | null;
  preparedBy?: string;
  approvedBy?: string;
  receiverName?: string;
  signatureBlocks?: A4SignatureBlock[];
  remarks?: string | null;
  termsText?: string;
  printedBy?: string;
  summaryBar?: A4MetaItem[];
}

const ALIGN_CLASS: Record<'start' | 'center' | 'end', string> = {
  start: 'text-start',
  center: 'text-center',
  end: 'text-end',
};

export const A4DocumentSheet: React.FC<A4DocumentSheetProps> = ({
  docTitleEn,
  docTitleAr,
  docNumber,
  docDate,
  statusLabel,
  qrValue,
  copyLabel = 'ORIGINAL',
  orientation = 'portrait',
  meta,
  columns,
  rows,
  showRowNumbers = true,
  subtotalSar,
  includeVat = false,
  signatureImageUrl,
  preparedBy = 'Storekeeper / Ops',
  approvedBy = 'Warehouse Manager',
  receiverName = 'Custodian / Receiver',
  signatureBlocks,
  remarks,
  termsText,
  printedBy,
  summaryBar,
}) => {
  const vatAmount = includeVat && subtotalSar ? Math.round(subtotalSar * 0.15 * 100) / 100 : 0;
  const grandTotal = subtotalSar ? Math.round((subtotalSar + vatAmount) * 100) / 100 : 0;
  const printedAt = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

  const resolvedSignatures: A4SignatureBlock[] = signatureBlocks ?? [
    { role: 'Prepared By', roleAr: 'أعده', name: preparedBy },
    { role: 'Approved By', roleAr: 'اعتمده', name: approvedBy, showStamp: true },
    {
      role: 'Custodian / Receiver',
      roleAr: 'المستلم',
      name: receiverName,
      signatureImageUrl,
    },
  ];

  return (
    <div
      className={`a4-print-sheet bg-white text-slate-900 rounded-lg border border-slate-300 p-6 space-y-4 text-[11px] shadow-sm ${
        orientation === 'landscape' ? 'a4-landscape' : ''
      }`}
    >
      {/* Commercial Bilingual Letterhead + Real QR */}
      <CompanyLetterhead
        docTitleEn={docTitleEn}
        docTitleAr={docTitleAr}
        docNumber={docNumber}
        docDate={docDate}
        statusLabel={statusLabel}
        qrValue={qrValue}
        copyLabel={copyLabel}
      />

      {/* Metadata Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-md bg-slate-50 border border-slate-200">
        {meta.map((m, i) => (
          <div key={i} className="min-w-0">
            <div className="text-[9px] uppercase tracking-wider font-bold text-slate-500">
              {m.label}
            </div>
            <div className="font-semibold text-[11px] text-slate-900 mt-0.5 break-words">
              {m.value}
            </div>
          </div>
        ))}
      </div>

      {/* Optional Executive Summary KPI Bar */}
      {summaryBar && summaryBar.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {summaryBar.map((s, i) => (
            <div
              key={i}
              className="px-3 py-2 rounded-md border border-slate-200 bg-white border-s-2 border-s-orange-500"
            >
              <div className="text-[9px] uppercase font-bold tracking-wider text-slate-500">
                {s.label}
              </div>
              <div className="font-mono font-extrabold text-[12px] text-slate-900 mt-0.5 tabular-nums">
                {s.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Line Items Table */}
      <div className="border border-slate-300 rounded-md overflow-hidden">
        <table className="w-full border-collapse tabular-nums">
          <thead>
            <tr className="bg-[#0f172a] text-white text-[9.5px] uppercase tracking-wider">
              {showRowNumbers && (
                <th className="px-2 py-2 font-bold text-center w-8 border-e border-slate-700">
                  #
                </th>
              )}
              {columns.map((c, idx) => (
                <th
                  key={idx}
                  className={`px-2.5 py-2 font-bold ${ALIGN_CLASS[c.align || 'start']} ${
                    c.widthClass || ''
                  } border-e last:border-e-0 border-slate-700`}
                >
                  <div>{c.header}</div>
                  {c.headerAr && (
                    <div className="font-arabic font-semibold text-[9px] text-slate-300 normal-case tracking-normal">
                      {c.headerAr}
                    </div>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (showRowNumbers ? 1 : 0)}
                  className="px-3 py-6 text-center text-slate-400 italic"
                >
                  No line items recorded.
                </td>
              </tr>
            ) : (
              rows.map((cells, rIdx) => (
                <tr
                  key={rIdx}
                  className={rIdx % 2 === 1 ? 'bg-slate-50/80' : 'bg-white'}
                >
                  {showRowNumbers && (
                    <td className="px-2 py-1.5 text-center font-mono text-[10px] text-slate-400 border-e border-slate-200">
                      {rIdx + 1}
                    </td>
                  )}
                  {cells.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className={`px-2.5 py-1.5 ${ALIGN_CLASS[columns[cIdx]?.align || 'start']} text-slate-800 border-e last:border-e-0 border-slate-100 align-top`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Optional VAT & Amount-in-Words Totals Block */}
      {subtotalSar !== undefined && subtotalSar > 0 && (
        <div className="print-totals-block flex flex-col sm:flex-row justify-between items-start sm:items-stretch gap-3 p-3 rounded-md bg-slate-50 border border-slate-300">
          <div className="flex-1 flex flex-col justify-between text-[10.5px] text-slate-600">
            <div>
              <span className="font-bold uppercase text-[9.5px] tracking-wider text-slate-500 block mb-0.5">
                Amount in Words / المبلغ كتابةً
              </span>
              <span className="font-semibold text-slate-800">
                {sarAmountInWords(grandTotal)}
              </span>
            </div>
            <div className="text-[9.5px] text-slate-500 mt-1">
              Currency: Saudi Riyal (SAR) • {includeVat ? 'Includes 15% KSA VAT' : 'VAT Not Applicable'}
            </div>
          </div>
          <div className="w-full sm:w-60 space-y-1 font-mono text-[11px] tabular-nums bg-white p-2.5 rounded border border-slate-200">
            <div className="flex justify-between">
              <span className="text-slate-500">Subtotal:</span>
              <span className="font-semibold">
                {subtotalSar.toLocaleString('en-US', { minimumFractionDigits: 2 })} SAR
              </span>
            </div>
            {includeVat && (
              <div className="flex justify-between">
                <span className="text-slate-500">VAT (15%):</span>
                <span className="font-semibold">
                  {vatAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })} SAR
                </span>
              </div>
            )}
            <div className="flex justify-between pt-1.5 mt-1 border-t-2 border-slate-800 font-extrabold text-slate-900 text-[12px]">
              <span>Grand Total:</span>
              <span>
                {grandTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })} SAR
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Remarks & Terms */}
      {(remarks || termsText) && (
        <div className="space-y-1.5 px-3 py-2 rounded-md border border-slate-200 bg-slate-50/50 text-[10px] text-slate-600">
          {remarks && (
            <div>
              <strong className="text-slate-800 uppercase tracking-wider text-[9px]">Remarks:</strong>{' '}
              {remarks}
            </div>
          )}
          {termsText && (
            <div className="text-[9.5px] text-slate-500 italic border-t border-slate-200 pt-1">
              {termsText}
            </div>
          )}
        </div>
      )}

      {/* Signature & Official Stamp Footer */}
      <div
        className={`print-sig-block grid gap-3 pt-2 ${
          resolvedSignatures.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
        }`}
      >
        {resolvedSignatures.map((sig, idx) => (
          <div
            key={idx}
            className="border border-slate-300 rounded-md p-2.5 flex flex-col justify-between min-h-[92px] bg-white"
          >
            <div className="flex items-center justify-between text-[9px] uppercase font-bold tracking-wider text-slate-500 border-b border-slate-200 pb-1">
              <span>{sig.role}</span>
              {sig.roleAr && <span className="font-arabic text-[9.5px]">{sig.roleAr}</span>}
            </div>

            <div className="flex-1 flex items-center justify-center py-1.5">
              {sig.signatureImageUrl ? (
                <img
                  src={sig.signatureImageUrl}
                  alt={`${sig.role} signature`}
                  className="h-10 max-w-full object-contain"
                />
              ) : sig.showStamp ? (
                <div className="w-16 h-10 rounded border border-dashed border-slate-300 flex items-center justify-center text-[8px] uppercase tracking-wider text-slate-400">
                  Official Stamp
                </div>
              ) : (
                <div className="h-8" />
              )}
            </div>

            <div className="border-t border-slate-300 pt-1 space-y-0.5">
              <div className="font-bold text-[10px] text-slate-900 truncate">{sig.name}</div>
              <div className="text-[8.5px] text-slate-400 font-mono">Date: ____ / ____ / 20__</div>
            </div>
          </div>
        ))}
      </div>

      {/* System Document Running Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-[9px] text-slate-500 font-mono">
        <span>
          {COMPANY_PROFILE.nameEn} • Ref: {docNumber}
        </span>
        <span>
          System-generated record • Printed {printedAt}
          {printedBy ? ` by ${printedBy}` : ''}
        </span>
        <span>{COMPANY_PROFILE.email}</span>
      </div>
    </div>
  );
};

export default A4DocumentSheet;
