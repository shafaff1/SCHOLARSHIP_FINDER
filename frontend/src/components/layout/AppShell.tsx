import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Bot,
  Compass,
  FileCheck2,
  FolderLock,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Scale,
  UserCheck,
  X,
} from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { StatusIndicator } from '../ui/Badge';
import { useToast } from '../ui/Toast';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
}

const primaryNav: NavItem[] = [
  { to: '/dashboard', label: 'Command Center', icon: <LayoutDashboard className="w-4 h-4" /> },
  { to: '/discover', label: 'India Discovery', icon: <Compass className="w-4 h-4" /> },
  { to: '/eligibility', label: 'Eligibility Check', icon: <Scale className="w-4 h-4" /> },
  { to: '/vault', label: 'Document Vault', icon: <FolderLock className="w-4 h-4" /> },
  { to: '/applications', label: 'Applications', icon: <FileCheck2 className="w-4 h-4" /> },
];

const intelligenceNav: NavItem[] = [
  { to: '/autopilot', label: 'Autopilot Agent', icon: <Bot className="w-4 h-4" /> },
  { to: '/activity', label: 'Activity Log', icon: <Activity className="w-4 h-4" /> },
  { to: '/profile', label: 'Profile & Security', icon: <UserCheck className="w-4 h-4" /> },
];

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="inline-flex items-center gap-2.5 group focus-visible:outline-none">
      <div className="w-8 h-8 rounded-lg bg-[#4C5C2D] flex items-center justify-center text-[#FBF6F6] shadow-xs group-hover:bg-[#6A7E3F] transition-colors">
        <GraduationCap className="w-4 h-4" />
      </div>
      {!compact && (
        <div className="flex items-center gap-1.5">
          <span className="font-montserrat font-bold text-[15px] tracking-tight text-[#4C5C2D]">
            ScholarFind
          </span>
          <span className="text-[10px] font-dm font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#6A7E3F]/14 text-[#4C5C2D] border border-[#6A7E3F]/28">
            IN
          </span>
        </div>
      )}
    </Link>
  );
}

export function AppShell({
  title,
  subtitle,
  actions,
  autopilotActive = true,
  studentName,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  autopilotActive?: boolean;
  studentName?: string;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { notify } = useToast();

  const displayName = studentName || user?.full_name || 'Student';
  const displayEmail = user?.email || '';

  const handleLogout = async () => {
    setMobileOpen(false);
    await logout();
    notify('Signed out safely.');
    navigate('/login', { replace: true });
  };

  const renderLink = (item: NavItem) => {
    const isActive =
      location.pathname === item.to ||
      (item.to !== '/dashboard' && location.pathname.startsWith(`${item.to}/`));

    return (
      <NavLink
        key={item.to}
        to={item.to}
        onClick={() => setMobileOpen(false)}
        className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-dm font-medium transition-all ${
          isActive
            ? 'bg-[#6A7E3F] text-[#FBF6F6] shadow-xs'
            : 'text-[#4C5C2D]/82 hover:bg-[#6A7E3F]/10 hover:text-[#4C5C2D]'
        }`}
      >
        <span className={isActive ? 'text-[#FBF6F6]' : 'text-[#6A7E3F]'}>{item.icon}</span>
        <span>{item.label}</span>
      </NavLink>
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between p-4 bg-[#FBF6F6]">
      <div className="space-y-6">
        <div className="flex items-center justify-between px-1 pt-1">
          <BrandLogo />
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close menu"
            className="lg:hidden p-1.5 rounded-lg text-[#4C5C2D]/70 hover:bg-[#6A7E3F]/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="space-y-5" aria-label="Workspace navigation">
          <div>
            <p className="px-3 mb-2 text-[11px] font-montserrat font-semibold uppercase tracking-wider text-[#4C5C2D]/55">
              India Scholarship Suite
            </p>
            <div className="space-y-1">{primaryNav.map(renderLink)}</div>
          </div>

          <div>
            <p className="px-3 mb-2 text-[11px] font-montserrat font-semibold uppercase tracking-wider text-[#4C5C2D]/55">
              Autonomous Engine
            </p>
            <div className="space-y-1">{intelligenceNav.map(renderLink)}</div>
          </div>
        </nav>
      </div>

      <div className="space-y-3 pt-4 border-t border-[#6A7E3F]/18">
        <Link
          to="/autopilot"
          onClick={() => setMobileOpen(false)}
          className="block rounded-lg p-3 bg-[#6A7E3F]/[0.07] border border-[#6A7E3F]/22 hover:border-[#6A7E3F]/45 transition"
        >
          <div className="flex items-center justify-between gap-2">
            <StatusIndicator
              active={autopilotActive}
              pulse={autopilotActive}
              label={autopilotActive ? 'Autopilot Active' : 'Autopilot Paused'}
            />
          </div>
          <p className="text-[11px] font-dm text-[#4C5C2D]/70 mt-1.5 leading-snug">
            Monitoring NSP, State SSP, AICTE, CSR & Trust schemes across India.
          </p>
        </Link>

        <div className="flex items-center justify-between gap-2 px-1 py-1">
          <Link
            to="/profile"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5 min-w-0 flex-1 rounded-lg px-1.5 py-1 hover:bg-[#6A7E3F]/10 transition"
          >
            <div className="w-8 h-8 rounded-full bg-[#4C5C2D] text-[#FBF6F6] flex items-center justify-center text-xs font-montserrat font-bold shrink-0">
              {displayName
                .split(' ')
                .map((n) => n[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-dm font-semibold text-[#4C5C2D] truncate">{displayName}</p>
              <p className="text-[11px] font-dm text-[#4C5C2D]/65 truncate">{displayEmail}</p>
            </div>
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className="p-2 rounded-lg text-[#4C5C2D]/70 hover:text-[#4C5C2D] hover:bg-[#6A7E3F]/12 transition cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FBF6F6] text-[#4C5C2D] flex">
      <aside className="hidden lg:block w-64 shrink-0 border-r border-[#6A7E3F]/20 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-[#4C5C2D]/35"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 w-72 max-w-[84vw] h-full border-r border-[#6A7E3F]/25 bg-[#FBF6F6] shadow-xl"
            >
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-[#FBF6F6]/95 backdrop-blur-xs border-b border-[#6A7E3F]/18">
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 rounded-lg border border-[#6A7E3F]/25 text-[#4C5C2D] hover:bg-[#6A7E3F]/10 cursor-pointer"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h1 className="font-montserrat font-bold text-lg sm:text-xl text-[#4C5C2D] truncate">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-xs font-dm text-[#4C5C2D]/70 truncate mt-0.5">{subtitle}</p>
                )}
              </div>
            </div>
            {actions && <div className="flex items-center gap-2.5 flex-wrap">{actions}</div>}
          </div>
        </header>

        <main className="flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
