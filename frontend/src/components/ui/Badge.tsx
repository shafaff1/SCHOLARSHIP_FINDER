import React from 'react';

export type BadgeTone = 'primary' | 'deep' | 'subtle' | 'outline' | 'solid' | 'dashed';

export interface BadgeProps {
  children: React.ReactNode;
  tone?: BadgeTone;
  icon?: React.ReactNode;
  className?: string;
}

export function Badge({ children, tone = 'subtle', icon, className = '' }: BadgeProps) {
  const tones: Record<BadgeTone, string> = {
    primary: 'bg-[#6A7E3F]/14 text-[#4C5C2D] border border-[#6A7E3F]/32',
    deep: 'bg-[#4C5C2D]/12 text-[#4C5C2D] border border-[#4C5C2D]/30',
    subtle: 'bg-[#6A7E3F]/8 text-[#4C5C2D]/90 border border-[#6A7E3F]/20',
    outline: 'bg-transparent text-[#4C5C2D] border border-[#4C5C2D]/35',
    dashed: 'bg-[#FBF6F6] text-[#4C5C2D] border border-dashed border-[#6A7E3F]/55',
    solid: 'bg-[#4C5C2D] text-[#FBF6F6] border border-[#4C5C2D]',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-0.5 text-xs font-dm font-medium tracking-tight whitespace-nowrap ${tones[tone]} ${className}`}
    >
      {icon}
      {children}
    </span>
  );
}

export function StatusIndicator({
  active = true,
  label,
  pulse = false,
}: {
  active?: boolean;
  label: string;
  pulse?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2 text-xs font-dm font-medium text-[#4C5C2D]">
      <span
        className={`inline-block w-2 h-2 rounded-full ${
          active ? 'bg-[#6A7E3F]' : 'bg-[#4C5C2D]/35'
        } ${pulse && active ? 'sf-agent-pulse' : ''}`}
      />
      {label}
    </span>
  );
}
