import { Loader2 } from 'lucide-react';

function GoogleLogoIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.105-2.96l-3.88-3.05c-1.09.73-2.48 1.16-4.225 1.16-3.25 0-6.01-2.19-6.995-5.14H1.01v3.14C3.03 21.15 7.21 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.005 14.01A7.19 7.19 0 0 1 4.62 12c0-.7.13-1.38.385-2.01V6.85H1.01A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.01 5.15l3.995-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.03 2.85 1.01 6.85l3.995 3.14C5.99 6.94 8.75 4.75 12 4.75Z"
      />
    </svg>
  );
}

export function GoogleAuthButton({
  onClick,
  loading = false,
  disabled = false,
  label = 'Continue with Google',
}: {
  onClick: () => void;
  loading?: boolean;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      className="w-full inline-flex items-center justify-center gap-2.5 rounded-lg border border-[#6A7E3F]/35 bg-[#FBF6F6] px-4 py-2.5 text-sm font-dm font-semibold text-[#4C5C2D] shadow-2xs transition-all duration-150 hover:bg-[#6A7E3F]/[0.08] hover:border-[#6A7E3F] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-[#6A7E3F] focus-visible:outline-offset-2 disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer"
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0 text-[#6A7E3F]" /> : <GoogleLogoIcon />}
      <span>{loading ? 'Redirecting to Google...' : label}</span>
    </button>
  );
}

export function AuthDivider({ label = 'or continue with email' }: { label?: string }) {
  return (
    <div className="relative flex items-center py-0.5">
      <div className="grow border-t border-[#6A7E3F]/18" />
      <span className="mx-3 shrink-0 text-[11px] font-dm font-medium uppercase tracking-[0.08em] text-[#4C5C2D]/58">
        {label}
      </span>
      <div className="grow border-t border-[#6A7E3F]/18" />
    </div>
  );
}
