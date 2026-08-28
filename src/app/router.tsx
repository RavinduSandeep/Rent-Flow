import { createBrowserRouter } from 'react-router-dom';
import { Root } from './Root';
import { AppLayout } from './AppLayout';
import { RequirePermission } from './RequirePermission';
import { LoginPage } from '@/features/auth/LoginPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { InventoryPage } from '@/features/inventory/InventoryPage';
import { CustomersPage } from '@/features/customers/CustomersPage';
import { CustomerDetailPage } from '@/features/customers/CustomerDetailPage';
import { RentalsPage } from '@/features/rentals/RentalsPage';
import { NewRentalPage } from '@/features/rentals/NewRentalPage';
import { RentalDetailPage } from '@/features/rentals/RentalDetailPage';
import { RemindersPage } from '@/features/reminders/RemindersPage';
import { ReturnsPage } from '@/features/returns/ReturnsPage';
import { ProcessReturnPage } from '@/features/returns/ProcessReturnPage';
import { PaymentsPage } from '@/features/payments/PaymentsPage';
import { MaintenancePage } from '@/features/maintenance/MaintenancePage';
import { ReservationsPage } from '@/features/reservations/ReservationsPage';
import { CalendarPage } from '@/features/calendar/CalendarPage';
import { ReportsPage } from '@/features/reports/ReportsPage';
import { AnalyticsPage } from '@/features/analytics/AnalyticsPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { UsersPage } from '@/features/users/UsersPage';
import { ScanPage } from '@/features/scan/ScanPage';

export const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { path: '/login', element: <LoginPage /> },
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'rentals', element: <RequirePermission cap="rentals.view"><RentalsPage /></RequirePermission> },
          { path: 'rentals/new', element: <RequirePermission cap="rentals.create"><NewRentalPage /></RequirePermission> },
          { path: 'rentals/:id', element: <RequirePermission cap="rentals.view"><RentalDetailPage /></RequirePermission> },
          { path: 'reminders', element: <RequirePermission cap="reminders.view"><RemindersPage /></RequirePermission> },
          { path: 'returns', element: <RequirePermission cap="returns.process"><ReturnsPage /></RequirePermission> },
          { path: 'returns/:rentalId', element: <RequirePermission cap="returns.process"><ProcessReturnPage /></RequirePermission> },
          { path: 'inventory', element: <RequirePermission cap="inventory.view"><InventoryPage /></RequirePermission> },
          { path: 'customers', element: <RequirePermission cap="customers.view"><CustomersPage /></RequirePermission> },
          { path: 'customers/:id', element: <RequirePermission cap="customers.view"><CustomerDetailPage /></RequirePermission> },
          { path: 'payments', element: <RequirePermission cap="payments.view"><PaymentsPage /></RequirePermission> },
          { path: 'maintenance', element: <RequirePermission cap="maintenance.manage"><MaintenancePage /></RequirePermission> },
          { path: 'reservations', element: <RequirePermission cap="reservations.manage"><ReservationsPage /></RequirePermission> },
          { path: 'calendar', element: <RequirePermission cap="rentals.view"><CalendarPage /></RequirePermission> },
          { path: 'reports', element: <RequirePermission cap="reports.view"><ReportsPage /></RequirePermission> },
          { path: 'analytics', element: <RequirePermission cap="reports.view"><AnalyticsPage /></RequirePermission> },
          { path: 'settings', element: <RequirePermission cap="settings.manage"><SettingsPage /></RequirePermission> },
          { path: 'users', element: <RequirePermission cap="users.manage"><UsersPage /></RequirePermission> },
          { path: 'scan', element: <RequirePermission cap="inventory.view"><ScanPage /></RequirePermission> },
        ],
      },
    ],
  },
]);
