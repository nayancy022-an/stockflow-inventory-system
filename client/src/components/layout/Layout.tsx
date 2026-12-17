
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';

const navigation = [
  { to: '/', label: 'Overview', icon: '▦', end: true },
  { to: '/products', label: 'Products', icon: '□' },
  { to: '/suppliers', label: 'Suppliers', icon: '◇' },
  { to: '/orders', label: 'Orders', icon: '⇄' },
];

const pageInfo: Record<string, { title: string; description: string }> = {
  '/': {
    title: 'Overview',
    description: 'Here is what is happening with your inventory today.',
  },
  '/products': {
    title: 'Products',
    description: 'Manage your products and keep track of stock.',
  },
  '/suppliers': {
    title: 'Suppliers',
    description: 'Manage supplier details and contacts.',
  },
  '/orders': {
    title: 'Orders',
    description: 'Manage your purchases and sales.',
  },
};

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentPage = pageInfo[location.pathname] ?? pageInfo['/'];
  const authNotice = (location.state as { authNotice?: unknown } | null)?.authNotice;

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileMenuOpen]);

  const handleLogout = async () => {
    const serverRevocationConfirmed = await logout();
    navigate('/login', {
      state: serverRevocationConfirmed
        ? undefined
        : {
            authNotice:
              'Signed out on this device, but server session revocation could not be confirmed. Reconnect and sign out again.',
          },
    });
  };

  return (
    <div className="min-h-screen bg-[#e9e5d9] text-[#263c30] md:flex">
      <aside className="relative z-30 flex w-full flex-col bg-[#254b38] text-[#f5f0e4] shadow-[0_3px_10px_rgba(27,48,34,0.12)] md:fixed md:inset-y-0 md:left-0 md:w-64 md:shadow-none">
        <div className="flex min-h-[68px] items-center justify-between gap-3 border-b border-white/10 px-4 sm:px-6 md:h-[76px]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/20 bg-[#e9e2cf] text-xl font-bold text-[#254b38] shadow-[inset_2px_2px_4px_rgba(255,255,255,0.7),3px_3px_6px_rgba(0,0,0,0.2)]">
              S
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-wide">StockFlow</h1>
              <p className="text-xs text-[#c4d0c2]">Inventory management</p>
            </div>
          </div>
          <button
            type="button"
            aria-controls="primary-navigation"
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileMenuOpen((open) => !open)}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-lg text-white hover:bg-white/15 focus-visible:outline-offset-2 md:hidden"
          >
            {mobileMenuOpen ? '×' : '☰'}
          </button>
        </div>

        <div className={`${mobileMenuOpen ? 'block' : 'hidden'} md:flex md:flex-1 md:flex-col`}>
          <div className="px-5 pb-2 pt-5 text-[10px] font-semibold uppercase tracking-[2px] text-[#c4d0c2] md:pt-7">
            Workspace
          </div>

          <nav id="primary-navigation" aria-label="Primary navigation" className="flex flex-col gap-1 px-3 pb-4">
            {navigation.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex min-w-0 flex-1 items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold transition-all duration-200 ${
                    isActive
                      ? 'border border-[#d9d1bc] bg-[#eee8d9] text-[#254b38] shadow-[inset_2px_2px_5px_rgba(255,255,255,0.8),3px_4px_8px_rgba(0,0,0,0.18)]'
                      : 'text-[#f0f3ed] hover:bg-white/10 hover:text-white'
                  }`
                }
                onClick={() => setMobileMenuOpen(false)}
              >
                <span aria-hidden="true" className="w-6 text-center text-lg">{item.icon}</span>
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="hidden border-t border-white/10 p-4 md:mt-auto md:block">
            <div className="mb-4 flex items-center gap-3 px-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-[#d9d1bc] font-semibold text-[#254b38] shadow-inner">
                {user?.name?.charAt(0)?.toUpperCase() || 'U'}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{user?.name}</p>
                <p className="text-xs capitalize text-[#bdcbbd]">
                  {user?.role?.toLowerCase()}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="w-full rounded-lg px-3 py-2.5 text-left text-sm text-[#f0f3ed] transition hover:bg-white/10 hover:text-white"
            >
              ↪ &nbsp; Sign out
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-white/10 px-5 py-4 md:hidden">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{user?.name}</p>
              <p className="text-xs capitalize text-[#c4d0c2]">{user?.role?.toLowerCase()}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="shrink-0 rounded-lg px-3 py-2 text-sm font-medium text-[#f0f3ed] hover:bg-white/10 hover:text-white"
            >
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <main className="min-h-screen min-w-0 flex-1 md:ml-64">
        <header className="flex min-h-[72px] items-center justify-between gap-3 border-b border-[#d8d2c3] bg-[#f5f1e7] px-4 sm:min-h-[76px] sm:px-8">
          <div>
            <h2 className="text-lg font-bold text-[#294b38] sm:text-xl">
              {currentPage.title}
            </h2>
            <p className="mt-1 hidden text-sm text-[#596653] sm:block">
              {currentPage.description}
            </p>
          </div>

          <div className="hidden items-center gap-2 rounded-full border border-[#cbd8c9] bg-[#e6ede2] px-3 py-1.5 text-xs font-semibold text-[#315d43] sm:flex">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#57845d]" />
            Workspace
          </div>
        </header>

        <div className="mx-auto w-full max-w-[1440px] p-4 sm:p-6 lg:p-8">
          {typeof authNotice === 'string' && (
            <div role="status" className="mb-4 rounded-xl border border-[#d0dfcd] bg-[#e8f0e5] p-3 text-sm font-medium text-[#376b43]">
              {authNotice}
            </div>
          )}
          <Outlet />
        </div>
      </main>
    </div>
  );
}
