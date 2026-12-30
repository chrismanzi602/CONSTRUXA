import React, { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  ClipboardCheck,
  LogOut,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { resolveSidebarForRoles } from '../../data/roleSidebars';
import { ConstruxaAiPanel } from '../ai/ConstruxaAiPanel';
import { Button, ConfirmDialog, Drawer, EmptyState, IntegrationNoticeBanner } from '../ui/Primitives';

export const AppLayout: React.FC = () => {
  const {
    currentUser,
    currentRoles,
    company,
    isCompanyLoaded,
    dataStatus,
    dataError,
    refreshWorkspace,
    notifications,
    approvals,
    threads,
    signOut,
    activeRoleLens,
    setActiveRoleLens,
    markNotificationRead,
    markAllNotificationsRead,
    aiDrawerOpen,
    setAiDrawerOpen,
    aiContextProjectId,
    setAiContextProjectId,
    projects,
    tasks,
    suppliers,
    employees,
    hasPermission,
  } = useApp();

  const location = useLocation();
  const { pathname, search } = location;
  const fullPath = `${pathname}${search}`;
  const navigate = useNavigate();

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  if (!currentUser) {
    return null;
  }

  // Exact role-specific sidebar strictly derived from the authenticated user's assigned roles
  const sidebarItems = resolveSidebarForRoles(currentRoles, activeRoleLens);
  const activeRoleLabel =
    activeRoleLens !== 'combined'
      ? currentRoles.find((r) => r.id === activeRoleLens)?.name || currentUser.title
      : currentRoles.length > 1
      ? `Combined (${currentRoles.length} roles)`
      : currentRoles[0]?.name || currentUser.title;

  const unreadNotifCount = notifications.filter((n) => !n.read).length;
  const unreadThreadCount = threads.reduce((sum, t) => sum + t.unreadCount, 0);
  const pendingApprovals = approvals.filter((a) => a.status === 'pending').length;

  // Permission-aware global search
  const q = globalQuery.trim().toLowerCase();
  const searchResults =
    q.length > 1
      ? [
          ...(hasPermission('projects.view')
            ? projects
                .filter((p) => p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q))
                .map((p) => ({ label: p.name, meta: `${p.code} · Project`, to: `/app/projects/${p.id}` }))
            : []),
          ...(hasPermission('tasks.view')
            ? tasks
                .filter((t) => t.title.toLowerCase().includes(q) || t.code.toLowerCase().includes(q))
                .map((t) => ({ label: t.title, meta: `${t.code} · Task`, to: '/app/tasks' }))
            : []),
          ...(hasPermission('suppliers.view')
            ? suppliers
                .filter((s) => s.businessName.toLowerCase().includes(q))
                .map((s) => ({ label: s.businessName, meta: 'Supplier', to: '/app/suppliers' }))
            : []),
          ...(hasPermission('workforce.view')
            ? employees
                .filter((e) => e.name.toLowerCase().includes(q) || e.email.toLowerCase().includes(q))
                .map((e) => ({ label: e.name, meta: `${e.position} · Employee`, to: '/app/employees' }))
            : []),
        ].slice(0, 8)
      : [];

  const isNavItemActive = (to: string): boolean => {
    if (to.includes('?')) return fullPath === to;
    if (to === '/app/overview') return pathname === '/app/overview';
    return pathname === to && !search;
  };

  const breadcrumb = (() => {
    const matched = sidebarItems.find((i) => isNavItemActive(i.to));
    if (matched) return `${activeRoleLabel} / ${matched.label}`;
    if (pathname.startsWith('/app/projects/')) {
      const p = projects.find((x) => x.id === pathname.split('/')[3]);
      return `Projects / ${p ? p.name : 'Project Workspace'}`;
    }
    const map: Record<string, string> = {
      '/app/overview': `${activeRoleLabel} / Dashboard`,
      '/app/approvals': 'Approvals Centre',
      '/app/ai': 'CONSTRUXA AI',
      '/app/communication': 'Communication Centre',
      '/app/subscription': 'Settings / Subscription',
      '/app/roles': 'Settings / Roles & Permissions',
      '/app/custom-roles': 'Settings / Custom Roles',
      '/app/profile': 'Personal Profile & Security',
      '/app/quantity-surveying': 'Quantity Surveying',
      '/app/storekeeper': 'Warehouse & Inventory',
      '/app/equipment': 'Equipment Management',
      '/app/site-operations': 'Site Operations',
      '/app/risk-compliance': 'Risk & Compliance',
      '/app/contracts': 'Contracts Register',
      '/app/professional-workspace': 'Private Engineer Workspace',
      '/app/supplier-workspace': 'Supplier Portal',
    };
    return map[pathname] || activeRoleLabel;
  })();

  const renderSidebar = (collapsed: boolean) => (
    <div className="flex flex-col h-full bg-slate-900 text-slate-200">
      <div className={`h-16 flex items-center border-b border-slate-800 shrink-0 ${collapsed ? 'justify-center px-2' : 'justify-between px-5'}`}>
        <Link to="/" className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap" aria-label="CONSTRUXA Home">
          {collapsed ? 'CX' : 'CONSTRUXA'}
        </Link>
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded text-slate-400 hover:text-white cursor-pointer"
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {!collapsed && (
        <div className="px-4 py-2.5 border-b border-slate-800/80 bg-slate-950/40">
          <div className="text-[11px] text-slate-400 truncate">
            {isCompanyLoaded && company.name ? company.name : 'Workspace'}
          </div>
          <div className="text-xs font-semibold text-white truncate mt-0.5">{activeRoleLabel}</div>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5" aria-label="Workspace navigation">
        {sidebarItems.map((item) => {
          const Icon = item.icon;
          const active = isNavItemActive(item.to) || (item.to === '/app/projects' && pathname.startsWith('/app/projects/'));
          return (
            <Link
              key={`${item.label}-${item.to}`}
              to={item.to}
              title={collapsed ? item.label : undefined}
              onClick={() => setMobileSidebarOpen(false)}
              className={`flex items-center rounded-md text-sm transition-colors whitespace-nowrap ${
                collapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2'
              } ${
                active
                  ? 'bg-blue-700 text-white font-medium'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0 opacity-90" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}

        <div className="pt-3 mt-3 border-t border-slate-800 space-y-0.5">
          {hasPermission('approvals.view') && (
            <Link
              to="/app/approvals"
              title={collapsed ? 'Approvals Centre' : undefined}
              onClick={() => setMobileSidebarOpen(false)}
              className={`flex items-center rounded-md text-xs transition-colors ${
                collapsed ? 'justify-center p-2.5' : 'justify-between gap-2 px-3 py-2'
              } ${pathname === '/app/approvals' ? 'bg-slate-800 text-white font-medium' : 'text-slate-300 hover:bg-slate-800 hover:text-white'}`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <ClipboardCheck className="w-3.5 h-3.5 shrink-0 opacity-85" />
                {!collapsed && <span>Approvals Centre</span>}
              </span>
              {!collapsed && pendingApprovals > 0 && (
                <span className="text-[11px] font-mono tabular-nums text-amber-300">{pendingApprovals}</span>
              )}
            </Link>
          )}
          <Link
            to="/app/communication"
            title={collapsed ? 'Messages & Notices' : undefined}
            onClick={() => setMobileSidebarOpen(false)}
            className={`flex items-center rounded-md text-xs transition-colors ${
              collapsed ? 'justify-center p-2.5' : 'justify-between gap-2 px-3 py-2'
            } ${pathname === '/app/communication' ? 'bg-slate-800 text-white font-medium' : 'text-slate-300 hover:bg-slate-800 hover:text-white'}`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-85" />
              {!collapsed && <span>Messages & Notices</span>}
            </span>
            {!collapsed && unreadThreadCount > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-blue-300">{unreadThreadCount}</span>
            )}
          </Link>
          {hasPermission('ai.use') && (
            <Link
              to="/app/ai"
              title={collapsed ? 'CONSTRUXA AI' : undefined}
              onClick={() => setMobileSidebarOpen(false)}
              className={`flex items-center rounded-md text-xs transition-colors ${
                collapsed ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2'
              } ${pathname === '/app/ai' ? 'bg-slate-800 text-white font-medium' : 'text-slate-300 hover:bg-slate-800 hover:text-white'}`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0 opacity-85" />
              {!collapsed && <span>CONSTRUXA AI</span>}
            </Link>
          )}
        </div>
      </nav>

      {/* Authenticated Account Info & Legitimate Multi-Role Lens Switcher */}
      <div className="p-3 border-t border-slate-800 shrink-0">
        {!collapsed ? (
          <div className="px-2.5 py-2 rounded-md bg-slate-800/70">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-md bg-blue-700 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {currentUser.avatarInitials}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">{currentUser.name}</div>
                <div className="text-[11px] text-slate-400 truncate">{currentUser.department || currentUser.title}</div>
              </div>
            </div>
            {/* Only shown when backend confirms this single user legitimately holds multiple roles */}
            {currentRoles.length > 1 && (
              <div className="mt-2.5 pt-2 border-t border-slate-700">
                <label className="block text-[11px] text-slate-400 mb-1" htmlFor="role-lens-select">
                  Assigned Role View
                </label>
                <select
                  id="role-lens-select"
                  value={activeRoleLens}
                  onChange={(e) => setActiveRoleLens(e.target.value)}
                  className="w-full text-xs bg-slate-900 border border-slate-700 text-slate-100 rounded px-2 py-1"
                >
                  <option value="combined">Combined ({currentRoles.length} roles)</option>
                  {currentRoles.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
        ) : (
          <div className="flex justify-center">
            <div className="w-8 h-8 rounded-md bg-blue-700 text-white text-xs font-semibold flex items-center justify-center" title={currentUser.name}>
              {currentUser.avatarInitials}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <aside className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-all duration-150 ${sidebarCollapsed ? 'w-16' : 'w-64'}`}>
        {renderSidebar(sidebarCollapsed)}
      </aside>

      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full shrink-0 shadow-2xl">{renderSidebar(false)}</div>
          <div className="flex-1 bg-slate-900/50" onClick={() => setMobileSidebarOpen(false)} />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="hidden lg:inline-flex p-1.5 -ml-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
            <div className="text-sm font-medium text-slate-700 truncate">{breadcrumb}</div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {currentUser.accountType !== 'supplier' && projects.length > 0 && (
              <select
                value={aiContextProjectId || ''}
                onChange={(e) => setAiContextProjectId(e.target.value || null)}
                aria-label="Select active project context"
                className="hidden xl:block text-xs bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 text-slate-700 max-w-[190px]"
              >
                <option value="">All Projects</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.code} · {p.name}</option>
                ))}
              </select>
            )}

            {/* Permission-aware Global Search */}
            <div className="relative hidden md:block">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
                placeholder="Search authorized records..."
                aria-label="Global permission-aware search"
                className="w-44 lg:w-56 pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:border-blue-700 focus:outline-none"
              />
              {searchFocused && q.length > 1 && (
                <div className="absolute right-0 mt-1 w-72 bg-white border border-slate-200 rounded-md shadow-lg py-1 z-50">
                  {searchResults.length > 0 ? (
                    searchResults.map((res, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onMouseDown={() => {
                          navigate(res.to);
                          setGlobalQuery('');
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-slate-50 cursor-pointer"
                      >
                        <div className="text-xs font-medium text-slate-900 truncate">{res.label}</div>
                        <div className="text-xs text-slate-500">{res.meta}</div>
                      </button>
                    ))
                  ) : (
                    <div className="px-3 py-3 text-xs text-slate-500">No matching authorized records found.</div>
                  )}
                </div>
              )}
            </div>

            {hasPermission('ai.use') && (
              <Button variant="outline" size="sm" onClick={() => setAiDrawerOpen(true)}>
                <Sparkles className="w-3.5 h-3.5 text-blue-700" />
                <span className="hidden sm:inline">Ask AI</span>
              </Button>
            )}

            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              className="relative p-2 rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              aria-label={`Notifications (${unreadNotifCount} unread)`}
            >
              <Bell className="w-4 h-4" />
              {unreadNotifCount > 0 && (
                <span className="absolute top-1 right-1 text-[10px] font-mono font-semibold text-white bg-blue-700 rounded px-1 leading-tight">
                  {unreadNotifCount}
                </span>
              )}
            </button>

            {/* Authenticated Account Menu (NO role impersonation or account switching) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((v) => !v)}
                className="flex items-center gap-2 pl-2 pr-2.5 py-1.5 rounded-md border border-slate-200 hover:bg-slate-50 cursor-pointer"
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
              >
                <span className="w-6 h-6 rounded bg-slate-900 text-white text-xs font-medium flex items-center justify-center">
                  {currentUser.avatarInitials}
                </span>
                <span className="hidden sm:inline text-xs font-medium text-slate-800 max-w-[100px] truncate">
                  {currentUser.name.split(' ')[0]}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              </button>

              {accountMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setAccountMenuOpen(false)} />
                  <div className="absolute right-0 mt-2 w-64 bg-white border border-slate-200 rounded-lg shadow-xl z-50 overflow-hidden" role="menu">
                    <div className="px-4 py-3 border-b border-slate-100 bg-slate-50">
                      <div className="text-xs font-semibold text-slate-900 truncate">{currentUser.name}</div>
                      <div className="text-xs text-slate-500 truncate">{currentUser.email}</div>
                      <div className="text-[11px] text-slate-600 mt-1 font-medium">{activeRoleLabel}</div>
                    </div>
                    <div className="py-1 border-b border-slate-100">
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          navigate('/app/profile');
                        }}
                        className="w-full text-left px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Profile & Security Settings
                      </button>
                      {hasPermission('settings.company') && (
                        <button
                          type="button"
                          onClick={() => {
                            setAccountMenuOpen(false);
                            navigate('/app/settings');
                          }}
                          className="w-full text-left px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Organization Settings
                        </button>
                      )}
                    </div>
                    <div className="p-1">
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          setSignOutConfirmOpen(true);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 text-xs text-red-700 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Sign Out
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto min-w-0">
          {(dataStatus === 'unavailable' || dataStatus === 'error') && dataError && (
            <IntegrationNoticeBanner
              tone="warning"
              message={`${dataError}`}
            />
          )}
          {dataStatus === 'error' && (
            <div className="mb-4">
              <Button variant="outline" size="sm" onClick={() => void refreshWorkspace()}>
                <RefreshCw className="w-3.5 h-3.5" />
                Retry Backend Sync
              </Button>
            </div>
          )}
          <Outlet />
        </main>
      </div>

      <Drawer open={notifOpen} onClose={() => setNotifOpen(false)} title="Notifications" subtitle={`${unreadNotifCount} unread updates`}>
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-200">
          <Link to="/app/communication" onClick={() => setNotifOpen(false)} className="text-xs font-medium text-blue-700 hover:underline">
            Open Communication Center
          </Link>
          {unreadNotifCount > 0 && (
            <button type="button" onClick={markAllNotificationsRead} className="text-xs text-slate-600 hover:text-slate-900 cursor-pointer">
              Mark all read
            </button>
          )}
        </div>
        {notifications.length === 0 ? (
          <EmptyState
            icon={<Bell className="w-5 h-5" />}
            title="No notifications yet"
            description="Approvals, project alerts, procurement updates, and system messages from your organization will appear here."
          />
        ) : (
          <div className="space-y-3">
            {notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  markNotificationRead(n.id);
                  setNotifOpen(false);
                  navigate(n.targetRoute);
                }}
                className={`w-full text-left p-3 rounded-md border transition-colors cursor-pointer ${
                  n.read ? 'bg-white border-slate-200' : 'bg-blue-50/50 border-blue-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="capitalize">{n.category}</span>
                  <span>{n.timestamp}</span>
                </div>
                <div className="text-sm font-medium text-slate-900 mt-1">{n.title}</div>
                <div className="text-xs text-slate-600 mt-0.5">{n.message}</div>
              </button>
            ))}
          </div>
        )}
      </Drawer>

      <Drawer open={aiDrawerOpen} onClose={() => setAiDrawerOpen(false)} title="CONSTRUXA AI" subtitle={`${activeRoleLabel} · Review before execution`} width="lg">
        <ConstruxaAiPanel compact onExpandFull={() => { setAiDrawerOpen(false); navigate('/app/ai'); }} />
      </Drawer>

      <ConfirmDialog
        open={signOutConfirmOpen}
        title="Sign out of CONSTRUXA?"
        description="Your in-memory session token will be cleared and you will be returned to the sign-in screen."
        confirmLabel="Sign Out"
        danger
        onCancel={() => setSignOutConfirmOpen(false)}
        onConfirm={async () => {
          setSignOutConfirmOpen(false);
          await signOut();
          navigate('/login', { replace: true });
        }}
      />
    </div>
  );
};
