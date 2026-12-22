import type { ReactNode } from 'react';
import { Switch } from './ui.js';

/** One on/off setting: what it is, what it does, and the switch. The whole row is the target. */
export function SettingSwitch({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={`flex min-h-[60px] cursor-pointer items-center gap-4 py-2.5 ${disabled ? 'opacity-60' : ''}`}>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold">{label}</span>
        {hint && <span className="block text-sm text-pretty text-slate-500">{hint}</span>}
      </span>
      <Switch label={label} checked={checked} onChange={onChange} disabled={disabled} />
    </label>
  );
}
