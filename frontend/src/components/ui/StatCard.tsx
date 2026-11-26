import React from 'react';
import { Card } from './Card';

export function StatCard({
  label,
  value,
  subtext,
  icon,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon: React.ReactNode;
  tone?: 'default' | 'tinted';
}) {
  return (
    <Card tone={tone} padding="md" className="flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-dm font-semibold uppercase tracking-wider text-[#4C5C2D]/68">
          {label}
        </span>
        <div className="w-8 h-8 rounded-lg bg-[#6A7E3F]/12 border border-[#6A7E3F]/20 flex items-center justify-center text-[#6A7E3F] shrink-0">
          {icon}
        </div>
      </div>
      <div>
        <div className="font-dm font-bold text-2xl sm:text-[28px] leading-tight text-[#4C5C2D] tabular-nums">
          {value}
        </div>
        {subtext && (
          <p className="text-xs font-dm text-[#4C5C2D]/70 mt-1 truncate">{subtext}</p>
        )}
      </div>
    </Card>
  );
}
