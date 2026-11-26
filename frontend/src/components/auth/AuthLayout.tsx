import React from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandLogo } from '../layout/AppShell';
import { Card } from '../ui';

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#FBF6F6] text-[#4C5C2D] flex flex-col">
      <header className="border-b border-[#6A7E3F]/18 bg-[#FBF6F6]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <BrandLogo />
          <Link
            to="/"
            className="text-xs sm:text-sm font-dm font-medium text-[#4C5C2D]/78 hover:text-[#6A7E3F] transition"
          >
            Back to overview
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Editorial Trust Panel */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-6 hidden lg:block"
        >
          <div className="rounded-xl bg-[#4C5C2D] text-[#FBF6F6] p-8 xl:p-10 space-y-6 border border-[#6A7E3F]/40 shadow-[0_18px_48px_-16px_rgba(76,92,45,0.38)]">
            <span className="inline-block text-[11px] font-dm font-semibold uppercase tracking-[0.18em] text-[#FBF6F6]/78">
              India Scholarship Intelligence
            </span>

            <h2 className="font-playfair font-bold text-3xl xl:text-4xl leading-tight text-[#FBF6F6]">
              Your private scholarship command center, tailored to Indian education.
            </h2>

            <blockquote className="font-cormorant italic text-2xl text-[#FBF6F6]/90 leading-snug border-l-2 border-[#6A7E3F] pl-4">
              “Every student profile, certificate, and eligibility check stays strictly isolated inside your verified account.”
            </blockquote>

            <div className="space-y-3 pt-2 text-sm font-dm text-[#FBF6F6]/86">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#FBF6F6] shrink-0 mt-0.5" />
                <span>Dedicated eligibility evaluation for NSP, State SSP, AICTE, CSR & NGO awards</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-[#FBF6F6] shrink-0 mt-0.5" />
                <span>Private document vault for Indian certificates — never shared publicly</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#FBF6F6] shrink-0 mt-0.5" />
                <span>HttpOnly authenticated sessions with server-enforced user data isolation</span>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Right Form Card */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.04, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-6 w-full max-w-md mx-auto"
        >
          <Card padding="lg" className="space-y-6">
            <div className="space-y-1.5">
              <h1 className="font-montserrat font-bold text-2xl text-[#4C5C2D]">{title}</h1>
              <p className="text-sm font-dm text-[#4C5C2D]/74 leading-relaxed">{subtitle}</p>
            </div>

            {children}

            {footer && (
              <div className="pt-4 border-t border-[#6A7E3F]/16 text-xs sm:text-sm font-dm text-[#4C5C2D]/78 text-center">
                {footer}
              </div>
            )}
          </Card>
        </motion.div>
      </main>
    </div>
  );
}
