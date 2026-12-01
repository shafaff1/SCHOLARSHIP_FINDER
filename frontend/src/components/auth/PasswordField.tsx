import React, { useId, useState } from 'react';
import { Check, Eye, EyeOff } from 'lucide-react';

export function PasswordField({
  label,
  value,
  onChange,
  placeholder = '••••••••',
  autoComplete,
  id,
  showStrength = false,
  error,
}: {
  label: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder?: string;
  autoComplete?: string;
  id?: string;
  showStrength?: boolean;
  error?: string;
}) {
  const [visible, setVisible] = useState(false);
  const autoId = useId();
  const inputId = id || `${label.toLowerCase().replace(/\s+/g, '-')}-${autoId}`;

  const rules = [
    { label: '8+ characters', ok: value.length >= 8 },
    { label: 'Uppercase letter', ok: /[A-Z]/.test(value) },
    { label: 'Lowercase letter', ok: /[a-z]/.test(value) },
    { label: 'Number', ok: /\d/.test(value) },
  ];
  const score = rules.filter((r) => r.ok).length;

  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block text-xs font-dm font-semibold text-[#4C5C2D]">
        {label}
      </label>
      <div className="relative">
        <input
          id={inputId}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          className="w-full rounded-lg bg-[#FBF6F6] border border-[#6A7E3F]/28 pl-3.5 pr-10 py-2.5 text-sm font-dm text-[#4C5C2D] placeholder:text-[#4C5C2D]/45 focus:outline-none focus:border-[#6A7E3F] focus:ring-2 focus:ring-[#6A7E3F]/20 transition"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-[#4C5C2D]/65 hover:text-[#4C5C2D] hover:bg-[#6A7E3F]/10 transition cursor-pointer"
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>

      {showStrength && value.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="grid grid-cols-4 gap-1.5">
            {[1, 2, 3, 4].map((step) => (
              <div
                key={step}
                className={`h-1 rounded-full transition-colors ${
                  score >= step ? 'bg-[#6A7E3F]' : 'bg-[#6A7E3F]/16'
                }`}
              />
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {rules.map((r) => (
              <span
                key={r.label}
                className={`inline-flex items-center gap-1 text-[11px] font-dm ${
                  r.ok ? 'text-[#6A7E3F] font-medium' : 'text-[#4C5C2D]/60'
                }`}
              >
                <Check className={`w-3 h-3 ${r.ok ? 'opacity-100' : 'opacity-30'}`} />
                {r.label}
              </span>
            ))}
          </div>
        </div>
      )}

      {error && <p className="text-xs font-dm text-[#4C5C2D] font-medium">{error}</p>}
    </div>
  );
}
