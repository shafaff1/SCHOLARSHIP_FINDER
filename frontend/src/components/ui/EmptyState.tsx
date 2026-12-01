import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from './Button';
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

export function ErrorState({
  title = 'Unable to load workspace data',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <Card padding="lg" className="text-center flex flex-col items-center justify-center py-12 border-[#4C5C2D]/35 bg-[#4C5C2D]/[0.04]">
      <div className="w-11 h-11 rounded-xl bg-[#4C5C2D]/12 border border-[#4C5C2D]/25 flex items-center justify-center text-[#4C5C2D] mb-3.5">
        <AlertCircle className="w-5 h-5" />
      </div>
      <h3 className="font-montserrat font-semibold text-base text-[#4C5C2D]">{title}</h3>
      <p className="text-sm font-dm text-[#4C5C2D]/78 max-w-lg mt-1.5 leading-relaxed">{message}</p>
      {onRetry && (
        <div className="mt-5">
          <Button variant="secondary" size="sm" onClick={onRetry} icon={<RefreshCw className="w-3.5 h-3.5" />}>
            Try Again
          </Button>
        </div>
      )}
    </Card>
  );
}
