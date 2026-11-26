import React from 'react';
import { Card } from './Card';

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <Card tone="tinted" padding="lg" className="text-center flex flex-col items-center justify-center py-12">
      <div className="w-11 h-11 rounded-xl bg-[#6A7E3F]/12 border border-[#6A7E3F]/25 flex items-center justify-center text-[#6A7E3F] mb-3.5">
        {icon}
      </div>
      <h3 className="font-montserrat font-semibold text-base text-[#4C5C2D]">{title}</h3>
      <p className="text-sm font-dm text-[#4C5C2D]/72 max-w-md mt-1.5">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </Card>
  );
}
