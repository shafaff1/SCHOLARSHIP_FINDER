import { motion } from 'framer-motion';

export function ProgressBar({
  value,
  label,
  showValue = true,
  height = 'h-2',
  tone = 'primary',
}: {
  value: number;
  label?: string;
  showValue?: boolean;
  height?: string;
  tone?: 'primary' | 'deep';
}) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="w-full">
      {(label || showValue) && (
        <div className="flex items-center justify-between text-xs font-dm mb-1.5">
          {label ? <span className="text-[#4C5C2D]/80 font-medium">{label}</span> : <span />}
          {showValue && <span className="font-semibold text-[#4C5C2D] tabular-nums">{clamped}%</span>}
        </div>
      )}
      <div className={`w-full ${height} rounded-full bg-[#6A7E3F]/14 overflow-hidden`}>
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${clamped}%` }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className={`h-full rounded-full ${tone === 'deep' ? 'bg-[#4C5C2D]' : 'bg-[#6A7E3F]'}`}
        />
      </div>
    </div>
  );
}
