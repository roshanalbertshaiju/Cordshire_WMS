import React from 'react';
import { Printer, X } from 'lucide-react';
import { COMPANY_PROFILE } from '../../config/companyProfile';
import { CompanyLetterhead } from '../../components/documents/CompanyLetterhead';
import { formatEquipmentLogRef } from '../utils/equipmentRefUtils.js';

export default function VehicleCustodySlipModal({ slip, onClose }) {
  if (!slip) return null;

  const isHandover = slip.handover_type === 'HANDOVER';
  const refNo = formatEquipmentLogRef('CUST', slip.id);
  const slipDate = slip.handover_date
    ? slip.handover_date.split('T')[0]
    : new Date().toISOString().split('T')[0];

  const safetyItems = [
    { label: 'Spare Tire', labelAr: 'إطار احتياطي', ok: Boolean(slip.spare_tire) },
    { label: 'Jack & Tools', labelAr: 'عفريتة وعدة', ok: Boolean(slip.tools_and_jack) },
    { label: 'Fire Extinguisher', labelAr: 'طفاية حريق', ok: Boolean(slip.fire_extinguisher) },
    { label: 'First Aid Kit', labelAr: 'حقيبة إسعاف', ok: Boolean(slip.first_aid_kit) },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#090c15]/85 backdrop-blur-md modal-print-overlay"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-[var(--bg-surface)] border border-[rgba(249,115,22,0.3)] rounded-[16px] shadow-2xl max-h-[92vh] flex flex-col overflow-hidden modal-print-dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-light)] no-print">
          <div className="flex items-center gap-2">
            <Printer size={16} className="text-orange-500" />
            <span className="text-sm font-extrabold tracking-wide text-[var(--text-primary)]">
              Official Vehicle Custody Slip
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-orange-500"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 modal-print-body">
          <div
            id="printable-custody-slip"
            className="a4-print-sheet bg-white text-slate-900 rounded-lg border border-slate-300 p-6 space-y-4 text-[11px]"
          >
            <CompanyLetterhead
              docTitleEn={isHandover ? 'Vehicle Custody Dispatch Slip' : 'Vehicle Custody Return Slip'}
              docTitleAr={isHandover ? 'محضر تسليم عهدة مركبة' : 'محضر استرجاع عهدة مركبة'}
              docNumber={refNo}
              docDate={slipDate}
              statusLabel={isHandover ? 'CUSTODY DISPATCH' : 'CUSTODY RETURN'}
              qrValue={`VEHICLE-CUSTODY|${refNo}|${slip.plate_number || slip.asset_id || 'NA'}`}
            />

            {/* 1. Vehicle Particulars */}
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800 border-b border-slate-300 pb-1 mb-2 flex justify-between">
                <span>1. Vehicle Information</span>
                <span className="font-arabic">بيانات المركبة</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 p-3 rounded-md bg-slate-50 border border-slate-200">
                <div>
                  <div className="text-[9px] uppercase font-bold text-slate-500">Asset Code / Name</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {slip.asset_id || '—'} / {slip.equipment_name || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase font-bold text-slate-500">Saudi Plate Number</div>
                  <div className="font-mono font-extrabold text-sky-700 mt-0.5">
                    {slip.plate_number || 'N/A'}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase font-bold text-slate-500">Operating Location</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {slip.project_name || 'Central Fleet'}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase font-bold text-slate-500">Odometer Reading</div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">
                    {Number(slip.odometer_km || 0).toLocaleString()} KM
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase font-bold text-slate-500">Fuel Gauge Level</div>
                  <div className="font-bold text-slate-900 mt-0.5">{slip.fuel_level || 'FULL'}</div>
                </div>
                <div>
                  <div className="text-[9px] uppercase font-bold text-slate-500">Cleanliness</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {slip.cleanliness_status || 'Clean'}
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Dispatch & Recipient */}
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800 border-b border-slate-300 pb-1 mb-2 flex justify-between">
                <span>2. Dispatch &amp; Recipient Details</span>
                <span className="font-arabic">بيانات المسلّم والمستلم</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-md bg-slate-50 border border-slate-200">
                <div>
                  <div className="text-[9px] uppercase font-bold text-slate-500">Dispatcher / Officer</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {slip.dispatcher_name || 'Fleet Supervisor'}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase font-bold text-slate-500">Role</div>
                  <div className="font-semibold text-slate-800 mt-0.5">Fleet Operations</div>
                </div>
                <div>
                  <div className="text-[9px] uppercase font-bold text-slate-500">Recipient / Driver</div>
                  <div className="font-bold text-slate-900 mt-0.5">{slip.recipient_name || '—'}</div>
                </div>
                <div>
                  <div className="text-[9px] uppercase font-bold text-slate-500">National ID / Iqama</div>
                  <div className="font-mono font-extrabold text-slate-900 mt-0.5">
                    {slip.recipient_iqama || '—'}
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Safety & Emergency Checklist */}
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800 border-b border-slate-300 pb-1 mb-2 flex justify-between">
                <span>3. Safety &amp; Emergency Equipment</span>
                <span className="font-arabic">معدات السلامة والطوارئ</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {safetyItems.map((item) => (
                  <div
                    key={item.label}
                    className={`px-2.5 py-2 rounded border text-[10px] font-bold flex items-center justify-between ${
                      item.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-rose-50 border-rose-200 text-rose-700'
                    }`}
                  >
                    <span>
                      {item.ok ? '✓' : '✗'} {item.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 4. Body Condition */}
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800 border-b border-slate-300 pb-1 mb-2 flex justify-between">
                <span>4. Body Condition &amp; Remarks</span>
                <span className="font-arabic">حالة الهيكل والملاحظات</span>
              </div>
              <div className="p-2.5 rounded-md bg-slate-50 border border-slate-200 text-[10.5px] text-slate-700 min-h-[38px]">
                {slip.body_condition_notes ||
                  'Vehicle body inspected in sound working condition with no notable body damage.'}
              </div>
            </div>

            {/* Terms & Signatures */}
            <div className="text-[9.5px] text-slate-500 italic bg-slate-50/70 px-3 py-2 rounded border border-slate-200">
              I, the recipient named above, acknowledge receipt of the vehicle with all listed
              accessories and agree to maintain it properly and bear responsibility for traffic
              violations under applicable Saudi TAMM / Traffic laws.
            </div>

            <div className="print-sig-block grid grid-cols-2 gap-4 pt-1">
              <div className="border border-slate-300 rounded-md p-3 flex flex-col justify-between min-h-[96px]">
                <div className="flex justify-between text-[9px] uppercase font-bold tracking-wider text-slate-500 border-b border-slate-200 pb-1">
                  <span>Dispatched By (Fleet Supervisor)</span>
                  <span className="font-arabic">المسلّم</span>
                </div>
                <div className="my-2 h-10 flex items-center justify-center">
                  <div className="w-20 h-9 rounded border border-dashed border-slate-300 flex items-center justify-center text-[8px] uppercase text-slate-400">
                    Official Stamp
                  </div>
                </div>
                <div className="border-t border-slate-300 pt-1 text-[10px] font-bold text-slate-900 flex justify-between">
                  <span>{slip.dispatcher_name || 'Fleet Supervisor'}</span>
                  <span className="font-mono text-[8.5px] text-slate-400">Date: ___/___/20__</span>
                </div>
              </div>

              <div className="border border-slate-300 rounded-md p-3 flex flex-col justify-between min-h-[96px]">
                <div className="flex justify-between text-[9px] uppercase font-bold tracking-wider text-slate-500 border-b border-slate-200 pb-1">
                  <span>Received By (Authorized Driver)</span>
                  <span className="font-arabic">المستلم</span>
                </div>
                <div className="my-2 h-10" />
                <div className="border-t border-slate-300 pt-1 text-[10px] font-bold text-slate-900 flex justify-between">
                  <span className="truncate">
                    {slip.recipient_name || 'Driver'} ({slip.recipient_iqama || '—'})
                  </span>
                  <span className="font-mono text-[8.5px] text-slate-400 shrink-0 ms-2">
                    Date: ___/___/20__
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-[9px] text-slate-500 font-mono">
              <span>
                {COMPANY_PROFILE.nameEn} • Ref: {refNo}
              </span>
              <span>TAMM Fleet Protocol • System-generated record</span>
              <span>{COMPANY_PROFILE.email}</span>
            </div>
          </div>

          <div className="flex justify-end gap-2 mt-4 no-print">
            <button type="button" onClick={() => window.print()} className="glass-button">
              <Printer size={14} /> Print Official Slip
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[var(--border-light)] text-xs font-semibold text-[var(--text-secondary)]"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
