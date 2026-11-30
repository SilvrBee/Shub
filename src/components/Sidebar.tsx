import { FocusEvent, MouseEvent, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  BarChart3,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  CheckSquare,
  Compass,
  FileText,
  HeartPulse,
  Home,
  LogIn,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sun,
  Timer,
  Wallet,
  X,
} from 'lucide-react';
import { DashboardView } from '../types/dashboard';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  activeView: DashboardView;
  onSelectView: (view: DashboardView) => void;
  isDark: boolean;
  supportedModes?: readonly ('light' | 'dark')[];
  onToggleTheme: () => void;
  pendingCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  user: User | null;
  isSigningIn: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

interface NavGroup {
  label: string;
  items: { id: DashboardView; label: string; icon: typeof Home }[];
}

interface FloatingTooltip {
  label: string;
  top: number;
  left: number;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'DAILY',
    items: [
      { id: DashboardView.Home, label: 'Home', icon: Home },
      { id: DashboardView.Planner, label: 'Planner', icon: CalendarClock },
      { id: DashboardView.Tasks, label: 'Tasks', icon: CheckSquare },
      { id: DashboardView.Focus, label: 'Focus', icon: Timer },
      { id: DashboardView.Habits, label: 'Habits', icon: CalendarCheck },
    ],
  },
  {
    label: 'LIFE',
    items: [
      { id: DashboardView.Journal, label: 'Journal', icon: BookOpen },
      { id: DashboardView.Body, label: 'Body', icon: HeartPulse },
      { id: DashboardView.Money, label: 'Money', icon: Wallet },
      { id: DashboardView.Life, label: 'Life', icon: Compass },
    ],
  },
  {
    label: 'INSIGHTS',
    items: [
      { id: DashboardView.Stats, label: 'Stats', icon: BarChart3 },
      { id: DashboardView.Reports, label: 'Reports', icon: FileText },
    ],
  },
];

function getInitials(nameOrEmail: string): string {
  const cleaned = nameOrEmail.trim();
  if (!cleaned) return 'U';
  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function Sidebar({
  activeView,
  onSelectView,
  isDark,
  supportedModes = ['light', 'dark'],
  onToggleTheme,
  pendingCount,
  mobileOpen,
  onCloseMobile,
  collapsed,
  onToggleCollapse,
  user,
  isSigningIn,
  onSignIn,
  onSignOut,
}: SidebarProps) {
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [tooltip, setTooltip] = useState<FloatingTooltip | null>(null);

  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.photoURL]);

  useEffect(() => {
    if (!collapsed) {
      setTooltip(null);
    }
  }, [collapsed]);

  const showTooltip = (
    el: HTMLElement | null,
    label: string,
    enabled: boolean
  ) => {
    if (!enabled || !el) return;
    const rect = el.getBoundingClientRect();
    setTooltip({
      label,
      top: rect.top + rect.height / 2,
      left: rect.right + 10,
    });
  };

  const hideTooltip = () => setTooltip(null);

  const bindCollapsedTooltip = (label: string, isCollapsed: boolean) =>
    isCollapsed
      ? {
          onMouseEnter: (e: MouseEvent<HTMLElement>) =>
            showTooltip(e.currentTarget, label, isCollapsed),
          onMouseLeave: hideTooltip,
          onFocus: (e: FocusEvent<HTMLElement>) =>
            showTooltip(e.currentTarget, label, isCollapsed),
          onBlur: hideTooltip,
        }
      : {};

  const isModeLocked = !(supportedModes.includes('light') && supportedModes.includes('dark'));
  const displayName = user?.displayName || user?.email?.split('@')[0] || 'Guest Workspace';
  const displaySubtext = user?.email || 'Local profile';

  const themeTooltipText = isModeLocked
    ? isDark
      ? 'Dark mode is required by the active style'
      : 'Light mode is required by the active style'
    : isDark
      ? 'Switch to light mode'
      : 'Switch to dark mode';

  const renderSidebarContent = (isMobileDrawer: boolean) => {
    const isCollapsed = !isMobileDrawer && collapsed;

    return (
      <div
        className={`cadence-sidebar flex h-full flex-col justify-between select-none transition-[width] duration-200 ease-out overflow-x-hidden ${
          isCollapsed ? 'w-[64px]' : 'w-[236px]'
        }`}
      >
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Quiet Workspace Identity */}
          <div
            className={`flex h-13 items-center shrink-0 transition-[padding] duration-200 ${
              isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
            }`}
            style={{
              borderBottom: 'var(--cadence-border-width) solid var(--cadence-border-subtle)',
            }}
          >
            <button
              type="button"
              onClick={() => {
                onSelectView(DashboardView.Home);
                onCloseMobile();
              }}
              aria-label={isCollapsed ? 'Cadence Home' : undefined}
              {...bindCollapsedTooltip('Cadence · Home', isCollapsed)}
              className={`group flex items-center gap-2.5 whitespace-nowrap shrink-0 rounded-[var(--cadence-radius-control)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cadence-accent)] ${
                isCollapsed ? 'justify-center p-1' : 'px-1.5 py-1'
              }`}
            >
              <span
                aria-hidden="true"
                className="w-6 h-6 rounded-[var(--cadence-radius-sm)] flex items-center justify-center text-[11px] font-semibold tracking-tight shrink-0 transition-colors"
                style={{
                  backgroundColor: 'var(--cadence-bg-input)',
                  border: 'var(--cadence-border-width) solid var(--cadence-border-color)',
                  color: 'var(--cadence-text-primary)',
                }}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: 'var(--cadence-accent)' }}
                />
              </span>
              {!isCollapsed && (
                <span
                  className="font-display text-[15px] font-semibold tracking-[-0.015em]"
                  style={{ color: 'var(--cadence-text-primary)' }}
                >
                  Cadence
                </span>
              )}
            </button>

            {!isCollapsed && (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation"
                className="cadence-btn-ghost lg:hidden p-1.5"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Primary Navigation */}
          <nav
            aria-label="Primary Navigation"
            onScroll={hideTooltip}
            className={`cadence-sidebar-nav py-3.5 overflow-y-auto overflow-x-hidden flex-1 ${
              isCollapsed ? 'px-2 space-y-2.5' : 'px-3 space-y-5'
            }`}
          >
            {NAV_GROUPS.map((group, groupIdx) => (
              <div
                key={group.label}
                className="space-y-0.5"
                style={
                  isCollapsed && groupIdx > 0
                    ? {
                        paddingTop: '0.5rem',
                        borderTop: 'var(--cadence-border-width) solid var(--cadence-border-subtle)',
                      }
                    : undefined
                }
              >
                {!isCollapsed && (
                  <p className="cadence-kicker-label px-2.5 pb-1.5 text-[10px]">
                    {group.label}
                  </p>
                )}
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeView === item.id;
                  const count = item.id === DashboardView.Tasks ? pendingCount : 0;
                  const tooltipLabel = count > 0 ? `${item.label} (${count})` : item.label;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectView(item.id);
                        onCloseMobile();
                      }}
                      aria-label={isCollapsed ? tooltipLabel : undefined}
                      aria-current={isActive ? 'page' : undefined}
                      {...bindCollapsedTooltip(tooltipLabel, isCollapsed)}
                      className={`group relative w-full flex items-center rounded-[var(--cadence-radius-control)] text-[13px] transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cadence-accent)] ${
                        isCollapsed
                          ? 'justify-center px-2 py-2'
                          : 'justify-between px-2.5 py-1.5'
                      }`}
                      style={
                        isActive
                          ? {
                              backgroundColor: 'var(--cadence-bg-hover)',
                              color: 'var(--cadence-text-primary)',
                              fontWeight: 500,
                            }
                          : {
                              color: 'var(--cadence-text-secondary)',
                              fontWeight: 450,
                            }
                      }
                    >
                      {isActive && !isCollapsed && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full"
                          style={{ backgroundColor: 'var(--cadence-accent)' }}
                        />
                      )}

                      <span
                        className={`flex items-center min-w-0 ${
                          isCollapsed ? 'justify-center' : 'gap-2.5'
                        }`}
                      >
                        <Icon
                          className="w-4 h-4 shrink-0 transition-colors duration-150"
                          style={{
                            color: isActive
                              ? 'var(--cadence-accent-text)'
                              : 'var(--cadence-text-muted)',
                          }}
                        />
                        {!isCollapsed && (
                          <span className="editorial-link truncate">{item.label}</span>
                        )}
                      </span>

                      {!isCollapsed && count > 0 && (
                        <span
                          className="font-mono text-[11px] tabular-nums ml-2"
                          style={{
                            color: isActive
                              ? 'var(--cadence-text-secondary)'
                              : 'var(--cadence-text-muted)',
                          }}
                        >
                          {count}
                        </span>
                      )}

                      {isCollapsed && count > 0 && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1.5 right-2 w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: 'var(--cadence-accent)' }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        {/* Quiet Utility & Account Footer */}
        <div
          className={`shrink-0 ${
            isCollapsed ? 'p-2 space-y-2' : 'p-3 space-y-2.5'
          }`}
          style={{
            borderTop: 'var(--cadence-border-width) solid var(--cadence-border-subtle)',
          }}
        >
          <PWAInstallButton variant="sidebar" compact={isCollapsed} />

          <div
            className={`flex items-center gap-1.5 ${
              isCollapsed ? 'flex-col' : ''
            }`}
          >
            <button
              type="button"
              onClick={onToggleTheme}
              disabled={isModeLocked}
              title={!isCollapsed ? themeTooltipText : undefined}
              aria-label={
                isModeLocked
                  ? 'Color mode locked by current style'
                  : isDark
                    ? 'Switch to light mode'
                    : 'Switch to dark mode'
              }
              {...bindCollapsedTooltip(themeTooltipText, isCollapsed)}
              className={`${
                isCollapsed ? 'w-full' : 'flex-1'
              } flex items-center justify-center p-2 rounded-[var(--cadence-radius-control)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cadence-accent)] ${
                isModeLocked ? 'cursor-not-allowed opacity-55' : 'hover:bg-[var(--cadence-bg-hover)]'
              }`}
              style={{
                backgroundColor: 'var(--cadence-bg-input)',
                color: 'var(--cadence-text-secondary)',
              }}
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectView(DashboardView.Settings);
                onCloseMobile();
              }}
              title={!isCollapsed ? 'Settings' : undefined}
              aria-label="Open settings"
              {...bindCollapsedTooltip('Settings', isCollapsed)}
              className={`${
                isCollapsed ? 'w-full' : 'flex-1'
              } flex items-center justify-center p-2 rounded-[var(--cadence-radius-control)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cadence-accent)]`}
              style={
                activeView === DashboardView.Settings
                  ? {
                      backgroundColor: 'var(--cadence-accent)',
                      color: '#ffffff',
                    }
                  : {
                      backgroundColor: 'var(--cadence-bg-input)',
                      color: 'var(--cadence-text-secondary)',
                    }
              }
            >
              <Settings className="w-3.5 h-3.5" />
            </button>

            {!isMobileDrawer && (
              <button
                type="button"
                onClick={onToggleCollapse}
                title={!isCollapsed ? 'Collapse sidebar' : undefined}
                aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                aria-expanded={!isCollapsed}
                {...bindCollapsedTooltip(
                  isCollapsed ? 'Expand sidebar' : 'Collapse sidebar',
                  isCollapsed
                )}
                className={`${
                  isCollapsed ? 'w-full' : ''
                } flex items-center justify-center p-2 rounded-[var(--cadence-radius-control)] transition-colors duration-150 hover:bg-[var(--cadence-bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cadence-accent)]`}
                style={{
                  backgroundColor: 'var(--cadence-bg-input)',
                  color: 'var(--cadence-text-secondary)',
                }}
              >
                {isCollapsed ? (
                  <PanelLeftOpen className="w-3.5 h-3.5" />
                ) : (
                  <PanelLeftClose className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          {user ? (
            isCollapsed ? (
              <div className="flex flex-col items-center gap-1.5 pt-0.5">
                <div
                  tabIndex={0}
                  aria-label={displayName}
                  {...bindCollapsedTooltip(displayName, true)}
                  className="rounded-[var(--cadence-radius-control)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cadence-accent)]"
                >
                  {user.photoURL && !avatarFailed ? (
                    <img
                      src={user.photoURL}
                      alt={`${displayName} avatar`}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="w-8 h-8 rounded-[var(--cadence-radius-control)] object-cover"
                      style={{
                        border: 'var(--cadence-border-width) solid var(--cadence-border-color)',
                      }}
                    />
                  ) : (
                    <div
                      className="w-8 h-8 rounded-[var(--cadence-radius-control)] flex items-center justify-center font-display text-[11px] font-semibold"
                      style={{
                        backgroundColor: 'var(--cadence-accent-soft)',
                        color: 'var(--cadence-accent-text)',
                        border: 'var(--cadence-border-width) solid var(--cadence-accent-ring)',
                      }}
                    >
                      {getInitials(displayName)}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={onSignOut}
                  aria-label="Sign out of Google"
                  {...bindCollapsedTooltip('Sign out', true)}
                  className="cadence-btn-ghost w-full flex items-center justify-center p-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div
                className="flex items-center justify-between gap-2 pt-1.5"
                style={{
                  borderTop: 'var(--cadence-border-width) solid var(--cadence-border-subtle)',
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {user.photoURL && !avatarFailed ? (
                    <img
                      src={user.photoURL}
                      alt={`${displayName} avatar`}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="w-7 h-7 rounded-[var(--cadence-radius-sm)] object-cover shrink-0"
                      style={{
                        border: 'var(--cadence-border-width) solid var(--cadence-border-color)',
                      }}
                    />
                  ) : (
                    <div
                      className="w-7 h-7 rounded-[var(--cadence-radius-sm)] flex items-center justify-center font-display text-[11px] font-semibold shrink-0"
                      style={{
                        backgroundColor: 'var(--cadence-accent-soft)',
                        color: 'var(--cadence-accent-text)',
                        border: 'var(--cadence-border-width) solid var(--cadence-accent-ring)',
                      }}
                    >
                      {getInitials(displayName)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p
                      className="text-[12px] font-medium truncate"
                      style={{ color: 'var(--cadence-text-primary)' }}
                    >
                      {displayName}
                    </p>
                    <p
                      className="text-[11px] truncate"
                      style={{ color: 'var(--cadence-text-muted)' }}
                    >
                      {displaySubtext}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onSignOut}
                  title="Sign out"
                  aria-label="Sign out of Google"
                  className="cadence-btn-ghost p-1.5 shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            )
          ) : isCollapsed ? (
            <div className="flex justify-center pt-0.5">
              <button
                type="button"
                disabled={isSigningIn}
                onClick={onSignIn}
                aria-label="Sign in with Google"
                {...bindCollapsedTooltip(
                  isSigningIn ? 'Signing in...' : 'Sign in with Google',
                  true
                )}
                className="w-full flex items-center justify-center p-2 rounded-[var(--cadence-radius-control)] transition-colors duration-150 disabled:opacity-50 hover:bg-[var(--cadence-bg-hover)]"
                style={{
                  border: 'var(--cadence-border-width) solid var(--cadence-border-color)',
                  color: 'var(--cadence-text-primary)',
                }}
              >
                <LogIn className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="pt-0.5">
              <GoogleSignInButton
                fullWidth
                disabled={isSigningIn}
                onClick={onSignIn}
                label={isSigningIn ? 'Signing in...' : 'Sign in with Google'}
              />
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">
        {renderSidebarContent(false)}
      </aside>

      {tooltip && collapsed && (
        <div
          role="tooltip"
          style={{ top: `${tooltip.top}px`, left: `${tooltip.left}px` }}
          className="cadence-popover pointer-events-none fixed z-50 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap -translate-y-1/2 hidden lg:block"
        >
          {tooltip.label}
        </div>
      )}

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/55"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{renderSidebarContent(true)}</div>
        </div>
      )}
    </>
  );
}
