import React, { useId } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  icon?: React.ReactNode;
}

export function Input({ label, hint, icon, className = '', id, ...props }: InputProps) {
  const autoId = useId();
  const inputId = id || (label ? `${label.toLowerCase().replace(/\s+/g, '-')}-${autoId}` : autoId);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-dm font-semibold text-[#4C5C2D]">
          {label}
        </label>
      )}
      <div className="relative">
        {icon && (
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6A7E3F] pointer-events-none">
            {icon}
          </span>
        )}
        <input
          id={inputId}
          className={`w-full rounded-lg bg-[#FBF6F6] border border-[#6A7E3F]/28 px-3.5 py-2 text-sm font-dm text-[#4C5C2D] placeholder:text-[#4C5C2D]/45 focus:outline-none focus:border-[#6A7E3F] focus:ring-2 focus:ring-[#6A7E3F]/20 transition disabled:bg-[#6A7E3F]/[0.05] disabled:text-[#4C5C2D]/70 disabled:cursor-not-allowed ${
            icon ? 'pl-9' : ''
          } ${className}`}
          {...props}
        />
      </div>
      {hint && <p className="text-[11px] font-dm text-[#4C5C2D]/65">{hint}</p>}
    </div>
  );
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: Array<{ label: string; value: string }>;
}

export function Select({ label, options, className = '', id, ...props }: SelectProps) {
  const autoId = useId();
  const selectId = id || (label ? `${label.toLowerCase().replace(/\s+/g, '-')}-${autoId}` : autoId);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={selectId} className="block text-xs font-dm font-semibold text-[#4C5C2D]">
          {label}
        </label>
      )}
      <div className="relative">
        <select
          id={selectId}
          className={`w-full appearance-none rounded-lg bg-[#FBF6F6] border border-[#6A7E3F]/28 pl-3.5 pr-9 py-2 text-sm font-dm text-[#4C5C2D] focus:outline-none focus:border-[#6A7E3F] focus:ring-2 focus:ring-[#6A7E3F]/20 transition cursor-pointer ${className}`}
          {...props}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown className="w-4 h-4 text-[#6A7E3F] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      </div>
    </div>
  );
}

export function SearchBar({
  value,
  onChange,
  placeholder = 'Search scholarships, providers, or fields...',
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <Search className="w-4 h-4 text-[#6A7E3F] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg bg-[#FBF6F6] border border-[#6A7E3F]/28 pl-10 pr-9 py-2.5 text-sm font-dm text-[#4C5C2D] placeholder:text-[#4C5C2D]/45 focus:outline-none focus:border-[#6A7E3F] focus:ring-2 focus:ring-[#6A7E3F]/20 transition"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-[#4C5C2D]/60 hover:text-[#4C5C2D] hover:bg-[#6A7E3F]/10 transition cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
