import React, { lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider } from './context/LanguageContext';
import { WarehouseProvider } from './context/WarehouseContext';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { AssetHubProvider } from './store/assetHubStore';
import { ModalProvider as FleetModalProvider } from './fleet/context/ModalContext';
import { FleetAdapterProvider } from './fleet/context/AppContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { AppLayout } from './layouts/AppLayout';
import { ModuleLayout } from './layouts/ModuleLayout';

const LoginPage = lazy(() => import('./pages/LoginPage'));

const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const RequestsPage = lazy(() => import('./pages/RequestsPage'));
const AssetsPage = lazy(() => import('./pages/AssetsPage'));
const FleetPage = lazy(() => import('./pages/FleetPage'));
const StoresOverviewPage = lazy(() => import('./pages/StoresOverviewPage'));
const WarehousesPage = lazy(() => import('./pages/WarehousesPage'));
const WarehouseDetailPage = lazy(() => import('./pages/WarehouseDetailPage'));
const StoreMovementsPage = lazy(() => import('./pages/StoreMovementsPage'));
const TransfersPage = lazy(() => import('./pages/TransfersPage'));
const HandoversPage = lazy(() => import('./pages/HandoversPage'));
const MaintenancePage = lazy(() => import('./pages/MaintenancePage'));
const AssetsCompliancePage = lazy(() => import('./pages/AssetsCompliancePage'));
const ConsumablesPage = lazy(() => import('./pages/ConsumablesPage'));
const CustodiansPage = lazy(() => import('./pages/CustodiansPage'));
const AuditPage = lazy(() => import('./pages/AuditPage'));
const ScannerPage = lazy(() => import('./pages/ScannerPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const UsersPage = lazy(() => import('./pages/UsersPage'));

const RedirectWithQuery: React.FC<{ to: string }> = ({ to }) => {
  const { search } = useLocation();
  return <Navigate to={`${to}${search}`} replace />;
};

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <LanguageProvider>
            <AuthProvider>
              <ToastProvider>
                <AssetHubProvider>
                  <FleetModalProvider>
                    <FleetAdapterProvider>
                      <WarehouseProvider>
                    <BrowserRouter>
                      <Routes>
                        <Route path="/login" element={<LoginPage />} />
                        <Route path="/" element={<AppLayout />}>
                          <Route index element={<Navigate to="/dashboard" replace />} />
                          <Route path="dashboard" element={<DashboardPage />} />

                          {/* 2. Requests (SSC ApprovalsHub) */}
                          <Route path="requests" element={<ModuleLayout moduleId="requests" />}>
                            <Route index element={<Navigate to="/requests/queue" replace />} />
                            <Route path="queue" element={<RequestsPage activeTab="queue" />} />
                            <Route path="history" element={<RequestsPage activeTab="history" />} />
                            <Route path="governance" element={<RequestsPage activeTab="governance" />} />
                          </Route>

                          {/* 3. Assets */}
                          <Route path="assets" element={<ModuleLayout moduleId="assets" />}>
                            <Route index element={<RedirectWithQuery to="/assets/register" />} />
                            <Route path="register" element={<AssetsPage excludeFleet />} />
                            <Route path="handovers" element={<HandoversPage />} />
                            <Route path="movements" element={<TransfersPage />} />
                            <Route path="maintenance" element={<MaintenancePage forcedTab="orders" excludeFleet />} />
                            <Route path="compliance" element={<AssetsCompliancePage />} />
                            <Route path="scanner" element={<ScannerPage />} />
                            <Route path="depreciation" element={<ReportsPage forcedTab="depreciation" />} />
                          </Route>

                          {/* 4. Fleet (Exact SSC ERP 9 Submodules) */}
                          <Route path="fleet" element={<ModuleLayout moduleId="fleet" hideTabs />}>
                            <Route index element={<Navigate to="/fleet/register" replace />} />
                            <Route path="register" element={<FleetPage activeTab="register" />} />
                            <Route path="renewals" element={<FleetPage activeTab="renewals" />} />
                            <Route path="violations" element={<FleetPage activeTab="violations" />} />
                            <Route path="compliance" element={<FleetPage activeTab="compliance" />} />
                            <Route path="movements" element={<FleetPage activeTab="movements" />} />
                            <Route path="service" element={<FleetPage activeTab="service" />} />
                            <Route path="fuel" element={<FleetPage activeTab="fuel" />} />
                            <Route path="cost-use" element={<FleetPage activeTab="cost-use" />} />
                            <Route path="depreciation" element={<FleetPage activeTab="depreciation" />} />
                          </Route>

                          {/* 5. Stores */}
                          <Route path="stores" element={<ModuleLayout moduleId="stores" />}>
                            <Route index element={<Navigate to="/stores/overview" replace />} />
                            <Route path="overview" element={<StoresOverviewPage />} />
                            <Route path="warehouses" element={<WarehousesPage />} />
                            <Route path="warehouses/:warehouseId" element={<WarehouseDetailPage />} />
                            <Route path="stock" element={<ConsumablesPage forcedTab="stock" />} />
                            <Route path="movements" element={<StoreMovementsPage />} />
                            <Route path="transfers" element={<StoreMovementsPage defaultTab="transfers" />} />
                            <Route path="grn" element={<StoreMovementsPage defaultTab="grn" />} />
                            <Route path="mir" element={<StoreMovementsPage defaultTab="mir" />} />
                            <Route path="ledger" element={<StoreMovementsPage defaultTab="ledger" />} />
                            <Route path="audits" element={<AuditPage />} />
                            <Route path="suppliers" element={<ConsumablesPage forcedTab="suppliers" />} />
                          </Route>

                          {/* 6. Reports */}
                          <Route path="reports" element={<ModuleLayout moduleId="reports" />}>
                            <Route index element={<Navigate to="/reports/depreciation" replace />} />
                            <Route path="depreciation" element={<ReportsPage forcedTab="depreciation" />} />
                            <Route path="register" element={<ReportsPage forcedTab="register" />} />
                            <Route path="site-valuation" element={<ReportsPage forcedTab="site_valuation" />} />
                            <Route path="transfers" element={<ReportsPage forcedTab="transfers" />} />
                            <Route path="handovers" element={<ReportsPage forcedTab="handovers" />} />
                            <Route path="maintenance" element={<ReportsPage forcedTab="maintenance" />} />
                            <Route path="consumables" element={<ReportsPage forcedTab="consumables" />} />
                          </Route>

                          {/* 7. Users */}
                          <Route path="users" element={<ModuleLayout moduleId="users" />}>
                            <Route index element={<Navigate to="/users/roles" replace />} />
                            <Route path="roles" element={<UsersPage />} />
                            <Route path="custodians" element={<CustodiansPage />} />
                          </Route>

                          {/* Backward-compatible Legacy Route Redirects */}
                          <Route path="warehouses" element={<RedirectWithQuery to="/stores/warehouses" />} />
                          <Route path="transfers" element={<RedirectWithQuery to="/assets/movements" />} />
                          <Route path="handovers" element={<RedirectWithQuery to="/assets/handovers" />} />
                          <Route path="maintenance" element={<RedirectWithQuery to="/assets/maintenance" />} />
                          <Route path="consumables" element={<RedirectWithQuery to="/stores/stock" />} />
                          <Route path="custodians" element={<RedirectWithQuery to="/users/custodians" />} />
                          <Route path="audits" element={<RedirectWithQuery to="/stores/audits" />} />
                          <Route path="scanner" element={<RedirectWithQuery to="/assets/scanner" />} />

                          <Route path="*" element={<Navigate to="/dashboard" replace />} />
                        </Route>
                      </Routes>
                    </BrowserRouter>
                  </WarehouseProvider>
                    </FleetAdapterProvider>
                  </FleetModalProvider>
                </AssetHubProvider>
              </ToastProvider>
            </AuthProvider>
          </LanguageProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
};

export default App;
