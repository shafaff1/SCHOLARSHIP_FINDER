import React from 'react';
import { GraduationCap, Loader2 } from 'lucide-react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export function SessionLoadingScreen() {
  return (
    <div className="min-h-screen bg-[#FBF6F6] text-[#4C5C2D] flex flex-col items-center justify-center p-6">
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="w-12 h-12 rounded-xl bg-[#4C5C2D] text-[#FBF6F6] flex items-center justify-center shadow-sm">
          <GraduationCap className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <p className="font-montserrat font-bold text-base text-[#4C5C2D]">ScholarFind AI</p>
          <div className="inline-flex items-center gap-2 text-xs font-dm text-[#4C5C2D]/72">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6A7E3F]" />
            Restoring your secure student session...
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProtectedRoute({
  children,
  allowIncompleteOnboarding = false,
}: {
  children: React.ReactNode;
  allowIncompleteOnboarding?: boolean;
}) {
  const { user, loading, onboardingCompleted } = useAuth();
  const location = useLocation();

  if (loading) {
    return <SessionLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (!allowIncompleteOnboarding && !onboardingCompleted) {
    return <Navigate to="/profile?onboarding=1" replace />;
  }

  return <>{children}</>;
}
