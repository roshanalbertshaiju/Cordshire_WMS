import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { BarChart3, Download, Printer } from 'lucide-react';
import { useAssetHub } from '../store/assetHubStore';
import { useWarehouseScope } from '../context/WarehouseContext';
import { useLanguage } from '../context/LanguageContext';
import { PageHeader } from '../components/common/PageHeader';
import { DataTable, Column } from '../components/common/DataTable';
import { CompanyLetterhead } from '../components/documents/CompanyLetterhead';
import { calculateDepreciation, formatSar } from '../lib/depreciation';

export type ReportTab =
  | 'depreciation'
  | 'register'
  | 'site_valuation'
  | 'transfers'
  | 'handovers'
  | 'maintenance'
  | 'consumables';

interface ReportsPageProps {
  forcedTab?: ReportTab;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({ forcedTab }) => {
  const { data } = useAssetHub();
  const { selectedWarehouseId } = useWarehouseScope();
  const { t } = useLanguage();
  const [tab, setTab] = useState<ReportTab>(forcedTab || 'depreciation');

  useEffect(() => {
    if (forcedTab) setTab(forcedTab);
  }, [forcedTab]);

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w])), [data.warehouses]);

  const scopedAssets = useMemo(
    () =>
      selectedWarehouseId === 'ALL'
        ? data.assets
        : data.assets.filter((a) => a.warehouse_id === selectedWarehouseId),
    [data.assets, selectedWarehouseId]
  );

  const depRows = useMemo(
    () =>
      scopedAssets
        .filter((a) => a.status !== 'DISPOSED' && Number(a.cost || 0) > 0)
        .map((a) => {
          const d = calculateDepreciation(a);
          return {
            id: a.id,
            code: a.asset_code,
            description: a.description,
            category: a.category,
            site: whMap.get(a.warehouse_id)?.code || 'HQ',
            purchaseDate: a.purchase_date || (d.isEstimatedDate ? 'Est. (1.5y)' : '—'),
            cost: d.cost,
            salvage: d.salvageValue,
            annualDep: d.annualDepreciation,
            accumDep: d.accumulatedDepreciation,
            nbv: d.netBookValue,
          };
        }),
    [scopedAssets, whMap]
  );

  const siteValRows = useMemo(() => {
    return data.warehouses.map((w) => {
      const list = data.assets.filter((a) => a.warehouse_id === w.id && a.status !== 'DISPOSED');
      const cost = list.reduce((s, a) => s + Number(a.cost || 0), 0);
      const nbv = list.reduce((s, a) => s + calculateDepreciation(a).netBookValue, 0);
      return { id: w.id, code: w.code, name: w.name, count: list.length, cost, nbv };
    });
  }, [data.warehouses, data.assets]);

  const exportMultiSheetExcel = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        depRows.map((r) => ({
          'Asset Code': r.code,
          Description: r.description,
          Category: r.category,
          Site: r.site,
          'Purchase Date': r.purchaseDate,
          'Cost (SAR)': r.cost,
          'Salvage (SAR)': r.salvage,
          'Annual Deprec. (SAR)': r.annualDep,
          'Accum. Deprec. (SAR)': r.accumDep,
          'Net Book Value (SAR)': r.nbv,
        }))
      ),
      'Depreciation & NBV'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        siteValRows.map((s) => ({
          Code: s.code,
          Site: s.name,
          'Asset Count': s.count,
          'Acquisition Cost (SAR)': s.cost,
          'Net Book Value (SAR)': s.nbv,
        }))
      ),
      'Site Valuation'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        scopedAssets.map((a) => ({
          Number: a.asset_number,
          'Asset Code': a.asset_code,
          'Old Code': a.old_code || '',
          'Serial No.': a.serial_no || '',
          Location: whMap.get(a.warehouse_id)?.code || '',
          Tracking: a.tracking_type,
          Category: a.category,
          Description: a.description,
          Model: a.model || '',
          'End User': a.custodian_name || '',
          Department: a.department_name || '',
          Status: a.status,
          Brand: a.brand || '',
          Branch: a.branch || '',
          'PO No.': a.po_no || '',
          Supplier: a.supplier || '',
          'Invoice No.': a.invoice_no || '',
          'Purchase Date': a.purchase_date || '',
          'JRD No.': a.jrd_no || '',
          Qty: a.quantity,
          'Cost (SAR)': a.cost ?? 0,
          'Last Handover': a.last_handover_at ? a.last_handover_at.slice(0, 10) : '',
          'Last Takeover': a.last_takeover_at ? a.last_takeover_at.slice(0, 10) : '',
        }))
      ),
      'Asset Register'
    );
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.transfers), 'Transfers');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.handovers), 'Handovers');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.maintenanceOrders), 'Maintenance');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.consumableStock), 'Consumables Stock');

    XLSX.writeFile(wb, `RUWA_Asset_Hub_Report_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const depColumns: Column<(typeof depRows)[0]>[] = [
    { key: 'code', header: 'Code', render: (r) => <span className="font-mono font-bold text-orange-500">{r.code}</span> },
    { key: 'desc', header: 'Description', render: (r) => <span className="line-clamp-1 max-w-xs">{r.description}</span> },
    { key: 'site', header: 'Site', render: (r) => <span className="font-mono">{r.site}</span> },
    { key: 'cost', header: 'Cost (SAR)', render: (r) => <span className="font-mono">{formatSar(r.cost)}</span> },
    { key: 'ann', header: 'Annual Dep.', render: (r) => <span className="font-mono text-amber-500">{formatSar(r.annualDep)}</span> },
    { key: 'acc', header: 'Accum. Dep.', render: (r) => <span className="font-mono">{formatSar(r.accumDep)}</span> },
    { key: 'nbv', header: 'NBV (SAR)', render: (r) => <span className="font-mono font-bold text-emerald-500">{formatSar(r.nbv)}</span> },
  ];

  const siteColumns: Column<(typeof siteValRows)[0]>[] = [
    { key: 'code', header: 'Code', render: (r) => <span className="font-mono font-bold text-orange-500">{r.code}</span> },
    { key: 'name', header: 'Site Name', render: (r) => <span className="font-semibold">{r.name}</span> },
    { key: 'cnt', header: 'Assets', render: (r) => <span className="font-mono">{r.count}</span> },
    { key: 'cost', header: 'Acquisition Cost', render: (r) => <span className="font-mono">{formatSar(r.cost)}</span> },
    { key: 'nbv', header: 'Net Book Value', render: (r) => <span className="font-mono font-bold text-emerald-500">{formatSar(r.nbv)}</span> },
  ];

  return (
    <div className="space-y-4 report-print-root">
      <div className="print-only mb-4">
        <CompanyLetterhead
          docTitleEn={`Asset Hub Report — ${tab.replace('_', ' ').toUpperCase()}`}
          docTitleAr="تقرير إداري وتحليلي للأصول"
          docNumber={`RPT-${tab.toUpperCase()}-${new Date().toISOString().slice(0, 10)}`}
          docDate={new Date().toISOString().slice(0, 10)}
          statusLabel="REPORT"
          copyLabel="MANAGEMENT COPY"
        />
      </div>
      <div className="no-print">
      <PageHeader
        icon={BarChart3}
        title={t('reportsTitle')}
        subtitle={t('reportsSubtitle')}
        actions={
          <div className="flex items-center gap-2.5 no-print">
            <button
              type="button"
              onClick={() => window.print()}
              className="fleet-export-btn"
            >
              <Printer size={14} /> {t('print')}
            </button>
            <button
              type="button"
              onClick={exportMultiSheetExcel}
              className="glass-button"
            >
              <Download size={15} /> {t('exportExcel')} (7 Sheets)
            </button>
          </div>
        }
      />
      </div>

      {!forcedTab && (
        <div className="flex flex-wrap gap-1.5 no-print">
          {(
            [
              ['depreciation', 'Depreciation & NBV'],
              ['site_valuation', 'Site Valuation'],
              ['register', 'Asset Register'],
              ['transfers', 'Transfer Ledger'],
              ['handovers', 'Handover History'],
              ['maintenance', 'Maintenance Costs'],
              ['consumables', 'Consumables & GRN/MIR'],
            ] as [ReportTab, string][]
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`fleet-filter-btn ${tab === k ? 'active' : ''}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {tab === 'depreciation' && <DataTable data={depRows} columns={depColumns} keyExtractor={(r) => r.id} />}
      {tab === 'site_valuation' && <DataTable data={siteValRows} columns={siteColumns} keyExtractor={(r) => r.id} />}
      {tab === 'register' && (
        <DataTable
          data={scopedAssets}
          columns={[
            { key: 'c', header: 'Code', render: (a) => <span className="font-mono font-bold text-orange-500">{a.asset_code}</span> },
            { key: 'd', header: 'Description', render: (a) => a.description },
            { key: 'cat', header: 'Category', render: (a) => a.category },
            { key: 's', header: 'Site', render: (a) => whMap.get(a.warehouse_id)?.code || 'HQ' },
            { key: 'cost', header: 'Cost', render: (a) => <span className="font-mono">{formatSar(a.cost)}</span> },
          ]}
          keyExtractor={(a) => a.id}
        />
      )}
      {tab === 'transfers' && (
        <DataTable
          data={data.transfers}
          columns={[
            { key: 'no', header: 'No.', render: (tr) => <span className="font-mono text-orange-500">{tr.transfer_no}</span> },
            { key: 'a', header: 'Asset', render: (tr) => `${tr.asset_code} — ${tr.asset_description}` },
            { key: 'r', header: 'Route', render: (tr) => `${whMap.get(tr.from_warehouse_id)?.code} → ${whMap.get(tr.to_warehouse_id)?.code}` },
            { key: 's', header: 'Status', render: (tr) => tr.status },
          ]}
          keyExtractor={(tr) => tr.id}
        />
      )}
      {tab === 'handovers' && (
        <DataTable
          data={data.handovers}
          columns={[
            { key: 'no', header: 'No.', render: (h) => <span className="font-mono text-orange-500">{h.handover_no}</span> },
            { key: 'a', header: 'Asset', render: (h) => `${h.asset_code} — ${h.asset_description}` },
            { key: 't', header: 'To Custodian', render: (h) => h.to_user_name || 'Store' },
            { key: 'd', header: 'Date', render: (h) => h.handover_date },
          ]}
          keyExtractor={(h) => h.id}
        />
      )}
      {tab === 'maintenance' && (
        <DataTable
          data={data.maintenanceOrders}
          columns={[
            { key: 'no', header: 'WO No.', render: (w) => <span className="font-mono text-orange-500">{w.order_no}</span> },
            { key: 'a', header: 'Asset', render: (w) => w.asset_code },
            { key: 'i', header: 'Issue', render: (w) => w.reported_issue },
            { key: 'c', header: 'Cost', render: (w) => <span className="font-mono">{formatSar(w.parts_cost + w.labor_cost)}</span> },
          ]}
          keyExtractor={(w) => w.id}
        />
      )}
      {tab === 'consumables' && (
        <DataTable
          data={data.grns}
          columns={[
            { key: 'no', header: 'GRN No.', render: (g) => <span className="font-mono text-orange-500">{g.grn_no}</span> },
            { key: 'po', header: 'PO No.', render: (g) => g.po_no },
            { key: 's', header: 'Site', render: (g) => whMap.get(g.warehouse_id)?.code || 'HQ' },
            { key: 't', header: 'Amount', render: (g) => <span className="font-mono">{formatSar(g.total_amount)}</span> },
          ]}
          keyExtractor={(g) => g.id}
        />
      )}
    </div>
  );
};

export default ReportsPage;
