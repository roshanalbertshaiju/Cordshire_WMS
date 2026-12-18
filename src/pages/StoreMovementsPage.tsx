import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeftRight, FileDown, FileUp, BookOpen } from 'lucide-react';
import { useAssetHub } from '../store/assetHubStore';
import { PageHeader } from '../components/common/PageHeader';
import { StockTransfersPage } from './StockTransfersPage';
import { ConsumablesPage } from './ConsumablesPage';
import { StockCardView } from '../components/stores/StockCardView';

type MovementTab = 'transfers' | 'grn' | 'mir' | 'ledger';

interface StoreMovementsPageProps {
  defaultTab?: MovementTab;
}

export const StoreMovementsPage: React.FC<StoreMovementsPageProps> = ({ defaultTab = 'transfers' }) => {
  const { data } = useAssetHub();
  const [searchParams, setSearchParams] = useSearchParams();

  const paramTab = searchParams.get('tab') as MovementTab | null;
  const [activeTab, setActiveTab] = useState<MovementTab>(paramTab || defaultTab);

  useEffect(() => {
    if (paramTab && (paramTab === 'transfers' || paramTab === 'grn' || paramTab === 'mir' || paramTab === 'ledger')) {
      setActiveTab(paramTab);
    } else {
      setActiveTab(defaultTab);
    }
  }, [paramTab, defaultTab]);

  const counts = useMemo(() => {
    const activeSto = (data.stockTransfers || []).filter(
      (tr) => tr.status === 'requested' || tr.status === 'in_transit'
    ).length;
    const grnCount = data.grns.length;
    const mirCount = data.mirs.length;
    const ledgerCount = (data.stockLedger || []).length;
    return { activeSto, grnCount, mirCount, ledgerCount };
  }, [data.stockTransfers, data.grns, data.mirs, data.stockLedger]);

  const switchTab = (next: MovementTab) => {
    setActiveTab(next);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', next);
    setSearchParams(nextParams, { replace: true });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={ArrowLeftRight}
        title="Store Movements"
        subtitle="Cross-site ledger for Inter-Warehouse Transfers (STO), Goods Receipts (GRN), and Material Issues (MIR)"
        badge={counts.activeSto > 0 ? `${counts.activeSto} ACTIVE STO` : undefined}
      />

      <div className="flex flex-wrap items-center gap-2 border-b border-wms-border-subtle pb-2.5">
        <button
          type="button"
          onClick={() => switchTab('transfers')}
          className={`fleet-filter-btn ${activeTab === 'transfers' ? 'active' : ''}`}
        >
          <ArrowLeftRight size={13} /> Stock Transfers (STO){' '}
          {counts.activeSto > 0 ? `(${counts.activeSto})` : ''}
        </button>
        <button
          type="button"
          onClick={() => switchTab('grn')}
          className={`fleet-filter-btn ${activeTab === 'grn' ? 'active' : ''}`}
        >
          <FileDown size={13} /> GRN (Receiving) ({counts.grnCount})
        </button>
        <button
          type="button"
          onClick={() => switchTab('mir')}
          className={`fleet-filter-btn ${activeTab === 'mir' ? 'active' : ''}`}
        >
          <FileUp size={13} /> MIR (Issues) ({counts.mirCount})
        </button>
        <button
          type="button"
          onClick={() => switchTab('ledger')}
          className={`fleet-filter-btn ${activeTab === 'ledger' ? 'active' : ''}`}
        >
          <BookOpen size={13} /> Stock Card (Ledger) ({counts.ledgerCount})
        </button>
      </div>

      {activeTab === 'transfers' && <StockTransfersPage embedded />}
      {activeTab === 'grn' && <ConsumablesPage forcedTab="grn" embedded />}
      {activeTab === 'mir' && <ConsumablesPage forcedTab="mir" embedded />}
      {activeTab === 'ledger' && <StockCardView />}
    </div>
  );
};

export default StoreMovementsPage;
