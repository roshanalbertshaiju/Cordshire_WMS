import React from 'react';
import '../fleet/fleet.css';
import Equipment from '../fleet/components/Equipment';

export type FleetTab =
  | 'register'
  | 'renewals'
  | 'violations'
  | 'compliance'
  | 'movements'
  | 'service'
  | 'fuel'
  | 'cost-use'
  | 'depreciation';

interface FleetPageProps {
  activeTab: FleetTab;
}

const TAB_MAP: Record<FleetTab, string> = {
  register: 'register',
  renewals: 'regularization',
  violations: 'violations',
  compliance: 'compliance',
  movements: 'allocation',
  service: 'service',
  fuel: 'fuel',
  'cost-use': 'tco',
  depreciation: 'depreciation',
};

export const FleetPage: React.FC<FleetPageProps> = ({ activeTab }) => {
  const initialTab = TAB_MAP[activeTab] || 'register';
  return <Equipment key="fleet" scope="fleet" initialTab={initialTab} />;
};

export default FleetPage;
