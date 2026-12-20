import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { TabLayout } from '@/components/layout/TabLayout';
import { UpdateBanner } from '@/components/layout/UpdateBanner';
import { ConfirmHost, ToastHost } from '@/components/ui';
import { AboutPage } from '@/features/settings/AboutPage';
import { MorePage } from '@/features/settings/MorePage';
import { PlaceholderPage } from '@/features/settings/PlaceholderPage';
import { MORE_SECTIONS } from '@/features/settings/sections';
import { ReportsPage } from '@/features/reports/ReportsPage';
import { TablesPage } from '@/features/tables/TablesPage';
import { TransactionsPage } from '@/features/transactions/TransactionsPage';

export function App() {
  return (
    <HashRouter>
      <div className="mx-auto flex h-dvh max-w-lg flex-col">
        <UpdateBanner />
        <Routes>
          <Route element={<TabLayout />}>
            <Route path="/meja" element={<TablesPage />} />
            <Route path="/transaksi" element={<TransactionsPage />} />
            <Route path="/laporan" element={<ReportsPage />} />
            <Route path="/lainnya" element={<MorePage />} />
          </Route>
          {MORE_SECTIONS.map((section) => (
            <Route
              key={section.path}
              path={`/lainnya/${section.path}`}
              element={<PlaceholderPage section={section} />}
            />
          ))}
          <Route path="/lainnya/tentang" element={<AboutPage />} />
          <Route path="*" element={<Navigate to="/meja" replace />} />
        </Routes>
      </div>
      <ToastHost />
      <ConfirmHost />
    </HashRouter>
  );
}
