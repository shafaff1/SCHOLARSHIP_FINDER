import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Compass,
  FolderLock,
  LogOut,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BrandLogo } from '../components/layout/AppShell';
import { Badge, Button, Card, StatusIndicator } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, formatShortDate } from '../lib/api';
import { extractOAuthCallbackResult } from '../lib/supabase';
import type { PublicOverview } from '../types';

export function LandingPage() {
  const { user, loading: authLoading, onboardingCompleted, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [overview, setOverview] = useState<PublicOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState('');

  useEffect(() => {
    const hash = typeof window !== 'undefined' ? window.location.hash : '';
    const oauth = extractOAuthCallbackResult(location.search, hash);
    if (!oauth.errorMessage && !oauth.hasCallbackTokens) return;

    const hashType = new URLSearchParams(hash.replace(/^#/, '')).get('type');
    const queryType = new URLSearchParams(location.search).get('type');
    if (hashType === 'recovery' || queryType === 'recovery') return;

    if (oauth.errorMessage) {
      navigate(`/login${location.search}${hash}`, { replace: true });
      return;
    }
    if (!authLoading && user) {
      navigate(onboardingCompleted ? '/dashboard' : '/profile?onboarding=1', { replace: true });
    }
  }, [location.search, user, authLoading, onboardingCompleted, navigate]);

  useEffect(() => {
    setOverviewLoading(true);
    setOverviewError('');
    api
      .getPublicOverview()
      .then(setOverview)
      .catch((err) => {
        setOverviewError(
          err instanceof Error ? err.message : 'Unable to fetch scholarship registry.'
        );
      })
      .finally(() => setOverviewLoading(false));
  }, []);

  const capabilities = [
    {
      title: 'India Scheme Discovery',
      desc: 'Search verified Central (NSP, AICTE, UGC), State (Tamil Nadu SSP & state portals), CSR, and NGO scholarships in ₹.',
      icon: <Compass className="w-5 h-5" />,
      to: '/discover',
    },
    {
      title: 'Indian Eligibility Engine',
      desc: 'Evaluates state domicile, income limits in ₹, Class 10/12 marks, CGPA, community, and first-graduate rules transparently.',
      icon: <Scale className="w-5 h-5" />,
      to: '/eligibility',
    },
    {
      title: 'Certificate Vault',
      desc: 'Organize Income, Community, Bonafide, First Graduate, 10th/12th marksheets, and Bank Passbook securely.',
      icon: <FolderLock className="w-5 h-5" />,
      to: '/vault',
    },
    {
      title: 'Portal-Ready Autopilot',
      desc: 'Monitors NSP & state deadlines, audits certificate gaps, and prepares manual portal submission packets.',
      icon: <Bot className="w-5 h-5" />,
      to: '/autopilot',
    },
  ];

  const primaryCtaTarget = user
    ? onboardingCompleted
      ? '/dashboard'
      : '/profile?onboarding=1'
    : '/signup';

  return (
    <div className="min-h-screen bg-[#FBF6F6] text-[#4C5C2D] flex flex-col">
      <header className="sticky top-0 z-30 bg-[#FBF6F6]/95 backdrop-blur-xs border-b border-[#6A7E3F]/18">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <BrandLogo />
          <nav className="hidden md:flex items-center gap-7 text-sm font-dm font-medium text-[#4C5C2D]/82">
            <a href="#intelligence" className="hover:text-[#6A7E3F] transition">
              Capabilities
            </a>
            <a href="#featured" className="hover:text-[#6A7E3F] transition">
              Indian Schemes
            </a>
            <Link to="/discover" className="hover:text-[#6A7E3F] transition">
              Discovery
            </Link>
            <Link to="/autopilot" className="hover:text-[#6A7E3F] transition">
              Autopilot
            </Link>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {user ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={logout}
                  className="hidden sm:inline-flex"
                  icon={<LogOut className="w-3.5 h-3.5" />}
                >
                  Sign Out
                </Button>
                <Link to={onboardingCompleted ? '/dashboard' : '/profile?onboarding=1'}>
                  <Button variant="primary" size="sm">
                    Command Center
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </Link>
              </>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="ghost" size="sm">
                    Sign In
                  </Button>
                </Link>
                <Link to="/signup">
                  <Button variant="primary" size="sm">
                    Create Account
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section — Playfair Display + DM Sans */}
      <section className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-12 pb-16 sm:pt-16 sm:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-7 space-y-6"
          >
            <Badge tone="primary">
              India Scholarship Intelligence Platform
            </Badge>

            <h1 className="font-playfair font-bold text-4xl sm:text-5xl lg:text-[52px] leading-[1.1] tracking-tight text-[#4C5C2D]">
              Calm, verified{' '}
              <span className="italic font-semibold text-[#6A7E3F]">scholarship clarity</span>{' '}
              for students across India.
            </h1>

            <p className="font-dm text-base sm:text-lg text-[#4C5C2D]/78 max-w-xl leading-relaxed">
              Built exclusively for students studying in India. ScholarFind AI maps Central
              Government (NSP, AICTE, UGC), State Welfare, CSR, and NGO scholarships directly to your
              academic profile and certificate vault.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link to={primaryCtaTarget}>
                <Button variant="primary" size="lg">
                  {user ? 'Open Command Center' : 'Get Started Free'}
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
              <Link to={user ? '/discover' : '/login'}>
                <Button variant="secondary" size="lg">
                  {user ? 'Explore Indian Schemes' : 'Sign In to Workspace'}
                </Button>
              </Link>
            </div>

            <div className="pt-4 flex flex-wrap items-center gap-x-8 gap-y-3 text-xs font-dm text-[#4C5C2D]/72 border-t border-[#6A7E3F]/16">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#6A7E3F]" />
                NSP, State SSP & CSR Verified Links
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#6A7E3F]" />
                Private Indian Certificate Vault
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Bot className="w-4 h-4 text-[#6A7E3F]" />
                Honest Eligibility & Manual Filing Support
              </span>
            </div>
          </motion.div>

          {/* Public Catalog Overview Card */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-5"
          >
            <Card padding="lg" className="space-y-5">
              <div className="flex items-center justify-between border-b border-[#6A7E3F]/16 pb-4">
                <div>
                  <span className="text-[11px] font-dm font-semibold uppercase tracking-wider text-[#6A7E3F]">
                    Verified India Scheme Registry
                  </span>
                  <h2 className="font-playfair font-bold text-xl text-[#4C5C2D] mt-0.5">
                    {user ? `Signed in as ${user.full_name}` : 'Central, State & CSR Index'}
                  </h2>
                </div>
                <StatusIndicator active pulse label="Registry Active" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-[#6A7E3F]/[0.06] border border-[#6A7E3F]/18 p-3.5">
                  <span className="text-[11px] font-dm text-[#4C5C2D]/68">Indexed Indian Schemes</span>
                  <p className="font-dm font-bold text-2xl text-[#4C5C2D] tabular-nums mt-0.5">
                    {overviewLoading ? '—' : (overview?.total_schemes ?? 0)}
                  </p>
                </div>
                <div className="rounded-lg bg-[#6A7E3F]/[0.06] border border-[#6A7E3F]/18 p-3.5">
                  <span className="text-[11px] font-dm text-[#4C5C2D]/68">Verified Official Portals</span>
                  <p className="font-dm font-bold text-2xl text-[#4C5C2D] tabular-nums mt-0.5">
                    {overviewLoading ? '—' : (overview?.verified_schemes ?? 0)}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {overviewLoading ? (
                  [0, 1].map((idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-[#6A7E3F]/16 bg-[#FBF6F6] p-3.5 space-y-2"
                    >
                      <div className="h-3 w-28 rounded sf-skeleton" />
                      <div className="h-4 w-4/5 rounded sf-skeleton" />
                      <div className="h-3 w-1/2 rounded sf-skeleton" />
                    </div>
                  ))
                ) : overviewError ? (
                  <div className="rounded-lg border border-[#4C5C2D]/25 bg-[#4C5C2D]/[0.05] p-3.5 text-xs font-dm text-[#4C5C2D]/82">
                    {overviewError}
                  </div>
                ) : (overview?.featured ?? []).length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#6A7E3F]/28 p-3.5 text-xs font-dm text-[#4C5C2D]/75">
                    Seed the Supabase <code className="font-semibold">scholarships</code> table to
                    preview live Indian schemes here.
                  </div>
                ) : (
                  (overview?.featured ?? []).slice(0, 2).map((item) => (
                    <div
                      key={item.id}
                      className="rounded-lg border border-[#6A7E3F]/20 bg-[#FBF6F6] p-3.5 space-y-1"
                    >
                      <div className="flex items-center justify-between text-xs font-dm gap-2">
                        <span className="font-semibold text-[#6A7E3F] truncate">
                          {item.scheme_category}
                        </span>
                        <span className="font-semibold text-[#4C5C2D] tabular-nums shrink-0">
                          {item.award_display}
                        </span>
                      </div>
                      <p className="text-sm font-dm font-medium text-[#4C5C2D]">{item.name}</p>
                      <p className="text-xs font-dm text-[#4C5C2D]/70">{item.portal_name}</p>
                    </div>
                  ))
                )}
              </div>

              <Link to={primaryCtaTarget} className="block">
                <Button variant="deep" className="w-full">
                  {user ? 'Open Personal Command Center' : 'Create Free Student Account'}
                  <ArrowUpRight className="w-4 h-4" />
                </Button>
              </Link>
            </Card>
          </motion.div>
        </div>
      </section>

      {/* Editorial Statement — Cormorant Garamond + DM Sans */}
      <section className="border-y border-[#6A7E3F]/18 bg-[#6A7E3F]/[0.04] py-14 sm:py-16">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-4">
          <p className="text-xs font-dm font-semibold uppercase tracking-[0.2em] text-[#6A7E3F]">
            Student-First Integrity
          </p>
          <blockquote className="font-cormorant italic font-medium text-2xl sm:text-4xl text-[#4C5C2D] leading-snug">
            “No Indian student should miss rightful fee support because NSP notifications, state domicile criteria, and certificate checklists felt scattered.”
          </blockquote>
          <p className="font-dm text-sm text-[#4C5C2D]/72 max-w-2xl mx-auto">
            ScholarFind AI strictly distinguishes verified official government and foundation portals
            from unverified notices, never guesses eligibility on missing data, and isolates every
            student's records behind authenticated sessions.
          </p>
        </div>
      </section>

      {/* Capabilities — Montserrat + DM Sans */}
      <section id="intelligence" className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-xs font-dm font-semibold uppercase tracking-wider text-[#6A7E3F]">
              India-First Architecture
            </p>
            <h2 className="font-montserrat font-bold text-2xl sm:text-3xl text-[#4C5C2D] mt-1">
              Built for Indian portals, certificates, and degree tracks.
            </h2>
          </div>
          <Link to={primaryCtaTarget}>
            <Button variant="secondary" size="sm">
              {user ? 'Open Suite' : 'Sign Up'}
            </Button>
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {capabilities.map((cap) => (
            <Link key={cap.title} to={cap.to} className="group block">
              <Card interactive padding="md" className="h-full flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="w-10 h-10 rounded-lg bg-[#6A7E3F]/12 border border-[#6A7E3F]/22 flex items-center justify-center text-[#6A7E3F] group-hover:bg-[#6A7E3F] group-hover:text-[#FBF6F6] transition-colors">
                    {cap.icon}
                  </div>
                  <h3 className="font-montserrat font-semibold text-base text-[#4C5C2D]">
                    {cap.title}
                  </h3>
                  <p className="font-dm text-sm text-[#4C5C2D]/75 leading-relaxed">{cap.desc}</p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-dm font-semibold text-[#6A7E3F] group-hover:text-[#4C5C2D]">
                  Open module
                  <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured Scholarships — Playfair Display + DM Sans */}
      <section id="featured" className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pb-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-dm font-semibold uppercase tracking-wider text-[#6A7E3F]">
              Verified Indian Schemes
            </p>
            <h2 className="font-playfair font-bold text-2xl sm:text-3xl text-[#4C5C2D] mt-1">
              Central, State, and CSR awards open across India.
            </h2>
          </div>
          <Link to="/discover">
            <Button variant="ghost" size="sm">
              Explore all Indian schemes
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {(overview?.featured ?? []).map((sch) => (
            <Card key={sch.id} interactive padding="md" className="flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone="primary">{sch.scheme_category}</Badge>
                  <span className="text-xs font-dm text-[#4C5C2D]/70 tabular-nums">
                    Due {formatShortDate(sch.deadline)}
                  </span>
                </div>
                <h3 className="font-playfair font-bold text-lg text-[#4C5C2D] leading-snug">
                  {sch.name}
                </h3>
                <p className="text-xs font-dm text-[#4C5C2D]/70">
                  {sch.provider} · {sch.state_scope}
                </p>
                <p className="text-sm font-dm font-semibold text-[#6A7E3F]">{sch.award_display}</p>
                <p className="text-xs font-dm text-[#4C5C2D]/78 line-clamp-2 leading-relaxed">
                  {sch.description}
                </p>
              </div>
              <Link to={`/eligibility/${sch.id}`}>
                <Button variant="secondary" size="sm" className="w-full">
                  Check Your Eligibility
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Button>
              </Link>
            </Card>
          ))}
        </div>
      </section>

      <footer className="mt-auto bg-[#4C5C2D] text-[#FBF6F6]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-5 space-y-3">
            <span className="font-montserrat font-bold text-lg text-[#FBF6F6] block">
              ScholarFind AI · India
            </span>
            <p className="font-dm text-sm text-[#FBF6F6]/78 max-w-sm leading-relaxed">
              Dedicated to Indian students discovering Central Government, State Welfare, CSR, NGO,
              and University scholarships in INR (₹).
            </p>
          </div>
          <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-6 text-sm font-dm">
            <div className="space-y-2">
              <p className="font-semibold text-[#FBF6F6]">Account</p>
              <ul className="space-y-1.5 text-[#FBF6F6]/75">
                <li><Link to="/login" className="hover:text-[#FBF6F6]">Sign In</Link></li>
                <li><Link to="/signup" className="hover:text-[#FBF6F6]">Create Account</Link></li>
                <li><Link to="/forgot-password" className="hover:text-[#FBF6F6]">Reset Password</Link></li>
              </ul>
            </div>
            <div className="space-y-2">
              <p className="font-semibold text-[#FBF6F6]">Workspace</p>
              <ul className="space-y-1.5 text-[#FBF6F6]/75">
                <li><Link to="/dashboard" className="hover:text-[#FBF6F6]">Command Center</Link></li>
                <li><Link to="/discover" className="hover:text-[#FBF6F6]">India Discovery</Link></li>
                <li><Link to="/eligibility" className="hover:text-[#FBF6F6]">Eligibility Engine</Link></li>
              </ul>
            </div>
            <div className="space-y-2">
              <p className="font-semibold text-[#FBF6F6]">Indian Workflows</p>
              <ul className="space-y-1.5 text-[#FBF6F6]/75">
                <li><Link to="/vault" className="hover:text-[#FBF6F6]">Certificate Vault</Link></li>
                <li><Link to="/applications" className="hover:text-[#FBF6F6]">Portal Checklists</Link></li>
                <li><Link to="/profile" className="hover:text-[#FBF6F6]">Profile & Security</Link></li>
              </ul>
            </div>
          </div>
        </div>
        <div className="border-t border-[#FBF6F6]/15">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-2 text-xs font-dm text-[#FBF6F6]/68">
            <span>ScholarFind AI · India-Only Scholarship Intelligence</span>
            <span>All figures in INR (₹) · Isolated per-user workspaces</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
