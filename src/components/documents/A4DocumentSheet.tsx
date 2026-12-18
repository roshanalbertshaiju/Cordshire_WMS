import React from 'react';
import { sarAmountInWords } from '../../lib/depreciation';

interface A4MetaItem {
  label: string;
  value: React.ReactNode;
}

interface A4Column {
  header: string;
  align?: 'start' | 'end';
}

interface A4DocumentSheetProps {
  docTitleEn: string;
  docTitleAr: string;
  docNumber: string;
  docDate: string;
  meta: A4MetaItem[];
  columns: A4Column[];
  rows: React.ReactNode[][];
  subtotalSar?: number;
  includeVat?: boolean;
  signatureImageUrl?: string | null;
  preparedBy?: string;
  approvedBy?: string;
  receiverName?: string;
  remarks?: string | null;
}

export const A4DocumentSheet: React.FC<A4DocumentSheetProps> = ({
  docTitleEn,
  docTitleAr,
  docNumber,
  docDate,
  meta,
  columns,
  rows,
  subtotalSar,
  includeVat = false,
  signatureImageUrl,
  preparedBy = 'Storekeeper / Ops',
  approvedBy = 'Warehouse Manager',
  receiverName = 'Custodian / Receiver',
  remarks,
}) => {
  const vatAmount = includeVat && subtotalSar ? Math.round(subtotalSar * 0.15 * 100) / 100 : 0;
  const grandTotal = subtotalSar ? Math.round((subtotalSar + vatAmount) * 100) / 100 : 0;

  return (
    <div className="bg-white text-slate-900 rounded-xl border border-slate-200 p-6 space-y-5 text-xs shadow-sm">
      {/* Bilingual Letterhead */}
      <div className="flex items-start justify-between border-b-2 border-orange-500 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-md bg-orange-500 text-white font-display font-extrabold flex items-center justify-center text-sm">
              R
            </div>
            <div>
              <div className="font-display font-extrabold text-base tracking-wide text-slate-900">
                RUWA ASSET HUB
              </div>
              <div className="font-arabic text-[11px] font-bold text-slate-500">مركز أصول روى</div>
            </div>
          </div>
          <div className="mt-2 font-bold text-sm text-slate-800">
            {docTitleEn} <span className="font-arabic text-slate-500 ms-1.5">• {docTitleAr}</span>
          </div>
        </div>
        <div className="text-end font-mono">
          <div className="px-2.5 py-1 rounded bg-slate-900 text-white font-bold text-xs inline-block">
            {docNumber}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Date: {docDate}</div>
        </div>
      </div>

      {/* Metadata Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
        {meta.map((m, i) => (
          <div key={i}>
            <div className="text-[10px] uppercase font-bold text-slate-500">{m.label}</div>
            <div className="font-semibold text-slate-900 mt-0.5">{m.value}</div>
          </div>
        ))}
      </div>

      {/* Line Items Table */}
      <div className="overflow-x-auto border border-slate-200 rounded-lg">
        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-[#0f172a] text-white text-[10.5px] uppercase tracking-wider">
              {columns.map((c, idx) => (
                <th key={idx} className={`px-3 py-2 font-bold text-${c.align || 'start'}`}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((cells, rIdx) => (
              <tr key={rIdx} className="hover:bg-slate-50">
                {cells.map((cell, cIdx) => (
                  <td
                    key={cIdx}
                    className={`px-3 py-2 text-${columns[cIdx]?.align || 'start'} text-slate-800`}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Optional VAT & Amount-in-Words */}
      {subtotalSar !== undefined && subtotalSar > 0 && (
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4 p-3 rounded-lg bg-slate-50 border border-slate-200">
          <div className="text-[11px] text-slate-600">
            <span className="font-bold text-slate-800">Amount in Words: </span>
            {sarAmountInWords(grandTotal)}
          </div>
          <div className="w-full sm:w-56 space-y-1 font-mono text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Subtotal:</span>
              <span>{subtotalSar.toLocaleString('en-US', { minimumFractionDigits: 2 })} SAR</span>
            </div>
            {includeVat && (
              <div className="flex justify-between">
                <span className="text-slate-500">VAT (15%):</span>
                <span>{vatAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })} SAR</span>
              </div>
            )}
            <div className="flex justify-between pt-1 border-t border-slate-300 font-bold text-slate-900">
              <span>Total:</span>
              <span>{grandTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })} SAR</span>
            </div>
          </div>
        </div>
      )}

      {remarks && (
        <div className="text-[11px] text-slate-600">
          <strong>Remarks:</strong> {remarks}
        </div>
      )}

      {/* Signature Footer */}
      <div className="grid grid-cols-3 gap-4 pt-4 border-t border-slate-200 text-center">
        <div>
          <div className="text-[10px] uppercase font-bold text-slate-500">Prepared By</div>
          <div className="mt-6 pt-1 border-t border-slate-300 font-semibold">{preparedBy}</div>
        </div>
        <div>
          <div className="text-[10px] uppercase font-bold text-slate-500">Approved By</div>
          <div className="mt-6 pt-1 border-t border-slate-300 font-semibold">{approvedBy}</div>
        </div>
        <div>
          <div className="text-[10px] uppercase font-bold text-slate-500">Custodian / Receiver</div>
          {signatureImageUrl ? (
            <img src={signatureImageUrl} alt="Signature" className="h-10 mx-auto my-1 object-contain" />
          ) : (
            <div className="h-6" />
          )}
          <div className="pt-1 border-t border-slate-300 font-semibold">{receiverName}</div>
        </div>
      </div>
    </div>
  );
};

export default A4DocumentSheet;
