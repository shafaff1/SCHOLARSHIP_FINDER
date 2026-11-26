import { CheckCircle2, Circle, Clock } from 'lucide-react';
import type { TimelineStep } from '../../types';

export function Timeline({ steps }: { steps: TimelineStep[] }) {
  return (
    <ol className="relative space-y-4 pl-6 before:content-[''] before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-px before:bg-[#6A7E3F]/28">
      {steps.map((step, idx) => {
        const isDone = step.status === 'completed';
        const isCurrent = step.status === 'current';
        return (
          <li key={`${step.stage}-${idx}`} className="relative">
            <span className="absolute -left-6 top-0.5 flex items-center justify-center w-[19px] h-[19px] rounded-full bg-[#FBF6F6]">
              {isDone ? (
                <CheckCircle2 className="w-[17px] h-[17px] text-[#6A7E3F]" />
              ) : isCurrent ? (
                <Clock className="w-[17px] h-[17px] text-[#4C5C2D]" />
              ) : (
                <Circle className="w-[15px] h-[15px] text-[#6A7E3F]/40" />
              )}
            </span>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`text-sm font-dm font-semibold ${
                  isDone || isCurrent ? 'text-[#4C5C2D]' : 'text-[#4C5C2D]/60'
                }`}
              >
                {step.stage}
              </span>
              <span className="text-xs font-dm text-[#4C5C2D]/60 tabular-nums">{step.date}</span>
            </div>
            <p className="text-xs font-dm text-[#4C5C2D]/72 mt-0.5 leading-relaxed">
              {step.detail}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
