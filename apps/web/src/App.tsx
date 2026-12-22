import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './store/AppContext';
import { AppShell } from './components/AppShell';
import { LoginPage } from './features/auth/LoginPage';
import { LiveDashboardPage } from './features/dashboard/LiveDashboardPage';
import { LayoutDesignerPage } from './features/layout-designer/LayoutDesignerPage';
import { FindStockPage } from './features/find-stock/FindStockPage';
import { RearrangePlannerPage } from './features/rearrange/RearrangePlannerPage';
import { MasterDataPage } from './features/masterdata/MasterDataPage';
import { MobileCounterPage } from './features/mobile/MobileCounterPage';
import { InstantAllocationPage } from './features/instant-allocation/InstantAllocationPage';

const AppRoutes: React.FC = () => {
  const { user, authLoading } = useApp();

  if (authLoading) {
    return (
      <div className="login-page">
        <div className="card">Loading Basilur WMS...</div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<LiveDashboardPage />} />
        <Route path="/designer" element={<LayoutDesignerPage />} />
        <Route path="/find" element={<FindStockPage />} />
        <Route path="/allocate" element={<InstantAllocationPage />} />
        <Route path="/rearrange" element={<RearrangePlannerPage />} />
        <Route path="/masterdata" element={<MasterDataPage />} />
        <Route path="/mobile" element={<MobileCounterPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
};

export const App: React.FC = () => (
  <BrowserRouter>
    <AppProvider>
      <AppRoutes />
    </AppProvider>
  </BrowserRouter>
);
