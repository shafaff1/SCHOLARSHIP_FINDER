import React from 'react';
import { AlertCircle, GraduationCap, RefreshCw } from 'lucide-react';
import { missingSupabaseEnvVars } from '../lib/supabase';
import { Button, Card } from './ui';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage:
        error instanceof Error ? error.message : 'An unexpected rendering error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FBF6F6] text-[#4C5C2D] flex items-center justify-center p-6">
          <Card padding="lg" className="max-w-md w-full space-y-4 text-center">
            <div className="w-11 h-11 rounded-xl bg-[#4C5C2D]/12 border border-[#4C5C2D]/25 flex items-center justify-center text-[#4C5C2D] mx-auto">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-montserrat font-bold text-lg text-[#4C5C2D]">
                Something went wrong
              </h1>
              <p className="text-xs sm:text-sm font-dm text-[#4C5C2D]/78 leading-relaxed">
                {this.state.errorMessage}
              </p>
            </div>
            <Button
              variant="primary"
              className="w-full"
              onClick={() => window.location.reload()}
              icon={<RefreshCw className="w-4 h-4" />}
            >
              Reload Page
            </Button>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}

export function MissingConfigScreen() {
  return (
    <div className="min-h-screen bg-[#FBF6F6] text-[#4C5C2D] flex items-center justify-center p-6">
      <Card padding="lg" className="max-w-lg w-full space-y-5 border-[#4C5C2D]/35">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#4C5C2D] text-[#FBF6F6] flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-montserrat font-bold text-lg text-[#4C5C2D]">
              ScholarFind AI Configuration Required
            </h1>
            <p className="text-xs font-dm text-[#4C5C2D]/72">
              Supabase environment variables are missing or contain placeholder values.
            </p>
          </div>
        </div>

        <div className="rounded-lg bg-[#6A7E3F]/[0.07] border border-[#6A7E3F]/25 p-4 space-y-2 text-xs sm:text-sm font-dm text-[#4C5C2D]">
          <p className="font-semibold">Missing variable(s):</p>
          <ul className="list-disc pl-5 space-y-1">
            {missingSupabaseEnvVars.map((envVar) => (
              <li key={envVar}>
                <code className="font-semibold">{envVar}</code>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs font-dm text-[#4C5C2D]/78 leading-relaxed">
          Add these variables in <code className="font-semibold">frontend/.env.local</code> for local
          development or under <strong>Netlify Site settings → Environment variables</strong> and trigger
          a new deploy.
        </p>
      </Card>
    </div>
  );
}
