import type { ComponentChildren } from 'preact';
import { useUniqueId } from './uid.ts';

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ComponentChildren;
  disabled?: boolean;
}

/** 켜기/끄기 스위치(role=switch). */
export function Switch({ checked, onChange, label, disabled }: SwitchProps) {
  const id = useUniqueId();
  return (
    <span class="uma-switch">
      <button
        type="button"
        role="switch"
        id={id}
        class="uma-switch__track"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      />
      <label for={id}>{label}</label>
    </span>
  );
}
