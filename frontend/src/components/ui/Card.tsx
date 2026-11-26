import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: 'default' | 'tinted' | 'soft' | 'deep';
  interactive?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

export function Card({
  tone = 'default',
  interactive = false,
  padding = 'md',
  className = '',
  children,
  ...props
}: CardProps) {
  const tones: Record<NonNullable<CardProps['tone']>, string> = {
    default: 'bg-[#FBF6F6] border border-[#6A7E3F]/22 shadow-[0_1px_2px_rgba(76,92,45,0.04),0_8px_24px_-8px_rgba(76,92,45,0.08)]',
    tinted: 'sf-surface-tinted',
    soft: 'sf-surface-soft',
    deep: 'bg-[#4C5C2D] text-[#FBF6F6] border border-[#4C5C2D] shadow-[0_8px_28px_-8px_rgba(76,92,45,0.28)]',
  };

  const paddings: Record<NonNullable<CardProps['padding']>, string> = {
    none: '',
    sm: 'p-4',
    md: 'p-5 sm:p-6',
    lg: 'p-6 sm:p-8',
  };

  return (
    <div
      className={`rounded-xl ${tones[tone]} ${paddings[padding]} ${
        interactive ? 'sf-card-interactive' : ''
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
