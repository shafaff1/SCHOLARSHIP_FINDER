import React from 'react';
import { Loader2 } from 'lucide-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'deep';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: React.ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  children,
  className = '',
  disabled,
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 font-dm font-semibold rounded-lg transition-all duration-150 cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-[#6A7E3F] focus-visible:outline-offset-2 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100';

  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary: 'bg-[#6A7E3F] text-[#FBF6F6] hover:bg-[#4C5C2D] shadow-xs',
    deep: 'bg-[#4C5C2D] text-[#FBF6F6] hover:bg-[#6A7E3F] shadow-xs',
    secondary:
      'bg-[#FBF6F6] border border-[#6A7E3F] text-[#4C5C2D] hover:bg-[#6A7E3F]/10 hover:border-[#4C5C2D]',
    ghost:
      'bg-transparent text-[#4C5C2D] hover:bg-[#6A7E3F]/10 border border-transparent',
  };

  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'text-xs px-3 py-1.5',
    md: 'text-sm px-4 py-2.5',
    lg: 'text-sm px-6 py-3',
  };

  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : icon}
      {children}
    </button>
  );
}
