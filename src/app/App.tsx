import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { TabLayout } from '@/components/layout/TabLayout';
import { UpdateBanner } from '@/components/layout/UpdateBanner';
import { ConfirmHost, ToastHost } from '@/components/ui';
import { ImportExportPage } from '@/features/data/ImportExportPage';
import { OrderPage } from '@/features/order/OrderPage';
import { PaymentPage } from '@/features/payment/PaymentPage';
import { PrintBanner } from '@/features/printer/PrintBanner';
import { PrinterPage } from '@/features/printer/PrinterPage';
import { CategoriesPage } from '@/features/settings/menu/CategoriesPage';
import { MenuPage } from '@/features/settings/menu/MenuPage';
import { StorePage } from '@/features/settings/StorePage';
import { ManageTablesPage } from '@/features/tables/ManageTablesPage';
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
          <Route path="/meja/:tableId" element={<OrderPage />} />
          <Route path="/bayar/:orderId" element={<PaymentPage />} />
          <Route path="/order/:orderId" element={<OrderPage />} />
          {MORE_SECTIONS.filter((s) => s.placeholder).map((section) => (
            <Route
              key={section.path}
              path={`/lainnya/${section.path}`}
              element={<PlaceholderPage section={section} />}
            />
          ))}
          <Route path="/lainnya/menu" element={<MenuPage />} />
          <Route path="/lainnya/kategori" element={<CategoriesPage />} />
          <Route path="/lainnya/import-export" element={<ImportExportPage />} />
          <Route path="/lainnya/meja" element={<ManageTablesPage />} />
          <Route path="/lainnya/toko" element={<StorePage />} />
          <Route path="/lainnya/printer" element={<PrinterPage />} />
          <Route path="/lainnya/tentang" element={<AboutPage />} />
          <Route path="*" element={<Navigate to="/meja" replace />} />
        </Routes>
        <PrintBanner />
      </div>
      <ToastHost />
      <ConfirmHost />
    </HashRouter>
  );
}
