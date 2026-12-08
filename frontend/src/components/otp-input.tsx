"use client";

import { useRef } from "react";

const LENGTH = 6;

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Wywoływane, gdy wszystkie 6 cyfr jest wypełnione (np. auto-submit). */
  onComplete?: (value: string) => void;
  disabled?: boolean;
  ariaLabel: string;
}

/**
 * 6 osobnych pól na cyfry kodu.
 * Stan trzyma rodzic jako jeden string ("12 4  " -> spacje = puste pola),
 * dzięki temu komponent jest "kontrolowany" i łatwo go wyczyścić z zewnątrz.
 */
export function OtpInput({
  value,
  onChange,
  onComplete,
  disabled,
  ariaLabel,
}: OtpInputProps) {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: LENGTH }, (_, i) => value[i] ?? " ");

  function focus(index: number) {
    inputs.current[Math.max(0, Math.min(LENGTH - 1, index))]?.focus();
  }

  function commit(next: string[]) {
    const joined = next.join("");
    onChange(joined.trimEnd());
    if (/^\d{6}$/.test(joined)) onComplete?.(joined);
  }

  function handleChange(index: number, raw: string) {
    // Bierzemy ostatnią wpisaną cyfrę (pole może już zawierać poprzednią)
    const digit = raw.replace(/\D/g, "").slice(-1);
    if (!digit) return;
    const next = [...digits];
    next[index] = digit;
    commit(next);
    focus(index + 1);
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace") {
      e.preventDefault();
      const next = [...digits];
      if (next[index] !== " ") {
        next[index] = " ";
      } else if (index > 0) {
        next[index - 1] = " ";
        focus(index - 1);
      }
      commit(next);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      focus(index - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      focus(index + 1);
    }
  }

  function handlePaste(index: number, e: React.ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "");
    if (!pasted) return;
    // Wklejony kod wypełnia pola od bieżącego (zwykle od pierwszego)
    const next = [...digits];
    for (let i = 0; i < pasted.length && index + i < LENGTH; i++) {
      next[index + i] = pasted[i];
    }
    commit(next);
    focus(index + pasted.length);
  }

  return (
    <div className="flex justify-between gap-2" role="group" aria-label={ariaLabel}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            inputs.current[i] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={2}
          disabled={disabled}
          value={d === " " ? "" : d}
          aria-label={`${ariaLabel} ${i + 1}`}
          onChange={(e) => handleChange(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={(e) => handlePaste(i, e)}
          onFocus={(e) => e.target.select()}
          className="font-mono-num h-12 w-full min-w-0 rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] text-center text-lg font-semibold text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none disabled:opacity-50"
        />
      ))}
    </div>
  );
}
