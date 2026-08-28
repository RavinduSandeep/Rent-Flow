import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { clsx } from 'clsx';
import { useAuth } from '@/features/auth/authStore';
import { useReminderTick } from './useReminderTick';
import { useOnlineStatus } from './useOnlineStatus';
import { GlobalSearch } from '@/features/search/GlobalSearch';
import { ToastContainer } from '@/components/toast';
import { ConfirmHost } from '@/components/confirm';
import type { Capability } from '@/domain/permissions';

interface NavItem {
  to: string;
  label: string;
  cap: Capability;
  icon: string;
}

const NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', cap: 'dashboard.view', icon: '▦' },
  { to: '/rentals', label: 'Rentals', cap: 'rentals.view', icon: '▤' },
  { to: '/reservations', label: 'Reservations', cap: 'reservations.manage', icon: '▧' },
  { to: '/reminders', label: 'Reminders', cap: 'reminders.view', icon: '◷' },
  { to: '/returns', label: 'Returns', cap: 'returns.process', icon: '↩' },
  { to: '/inventory', label: 'Inventory', cap: 'inventory.view', icon: '▣' },
  { to: '/customers', label: 'Customers', cap: 'customers.view', icon: '☺' },
  { to: '/payments', label: 'Payments', cap: 'payments.view', icon: '₨' },
  { to: '/maintenance', label: 'Maintenance', cap: 'maintenance.manage', icon: '⚙' },
  { to: '/calendar', label: 'Calendar', cap: 'rentals.view', icon: '▥' },
  { to: '/analytics', label: 'Analytics', cap: 'reports.view', icon: '📊' },
  { to: '/reports', label: 'Reports', cap: 'reports.view', icon: '▨' },
  { to: '/settings', label: 'Settings', cap: 'settings.manage', icon: '⚑' },
  { to: '/users', label: 'Users', cap: 'users.manage', icon: '⚇' },
];

export function AppLayout() {
  const { user, logout, can } = useAuth();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const [mobileOpen, setMobileOpen] = useState(false);
  useReminderTick();

  useEffect(() => {
    if (!user) navigate('/login', { replace: true });
  }, [user, navigate]);

  if (!user) return null;
  const items = NAV.filter((n) => can(n.cap));

  return (
    <div className="flex min-h-screen bg-slate-100">
      {/* Sidebar (desktop) */}
      <aside className="hidden w-60 flex-shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex items-center gap-2 px-5 py-4">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 font-bold text-white">R</span>
          <span className="text-lg font-semibold text-slate-800">RentFlow</span>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
          {items.map((n) => (
            <SideLink key={n.to} {...n} />
          ))}
        </nav>
        <div className="border-t border-slate-200 p-3 text-xs text-slate-500">
          <div className="font-medium text-slate-700">{user.full_name}</div>
          <div>{user.role.replace(/_/g, ' ')}</div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-2.5 backdrop-blur no-print">
          <button className="lg:hidden" onClick={() => setMobileOpen((v) => !v)} aria-label="Menu">☰</button>
          <div className="min-w-0 flex-1">
            <GlobalSearch />
          </div>
          <span
            className={clsx(
              'hidden items-center gap-1 rounded-full px-2 py-1 text-xs font-medium sm:inline-flex',
              online ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800',
            )}
            title="Local-first: the app works offline; this reflects internet connectivity."
          >
            <span className={clsx('h-2 w-2 rounded-full', online ? 'bg-emerald-500' : 'bg-amber-500')} />
            {online ? 'Online' : 'Offline'}
          </span>
          <button onClick={() => { logout(); navigate('/login'); }} className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100">
            Sign out
          </button>
        </header>

        {/* Mobile nav drawer */}
        {mobileOpen && (
          <div className="border-b border-slate-200 bg-white p-2 lg:hidden no-print">
            <div className="grid grid-cols-2 gap-1">
              {items.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.to === '/'}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    clsx('rounded-lg px-3 py-2 text-sm', isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600')
                  }
                >
                  <span className="mr-2">{n.icon}</span>
                  {n.label}
                </NavLink>
              ))}
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
      <ToastContainer />
      <ConfirmHost />
    </div>
  );
}

function SideLink({ to, label, icon }: NavItem) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) =>
        clsx(
          'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
          isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100',
        )
      }
    >
      <span className="w-5 text-center text-base">{icon}</span>
      {label}
    </NavLink>
  );
}
