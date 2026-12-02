/**
 * One filter: a button that opens a short list of choices.
 *
 * Built from native parts so behaviour comes for free: a real button, and
 * real checkboxes (or radios, when only one value can be chosen) inside a
 * labelled group.
 *
 * Keyboard, in the manner of a select:
 *   on the button   Enter / Space / ArrowDown / ArrowUp open the list
 *   in the list     ArrowDown / ArrowUp move between choices (wrapping,
 *                   skipping unavailable ones); Home / End jump to the ends;
 *                   typing letters jumps to the next choice that starts so;
 *                   Space or Enter ticks or unticks
 *   anywhere        Escape closes and returns focus to the button; moving
 *                   focus out of the filter closes it too
 */
import {useEffect, useId, useRef, useState} from 'react';

export interface FilterOption {
  value: string;
  label: string;
  /** Photos this choice would show, given the other filters. */
  count: number;
  disabled?: boolean;
}

interface Props {
  label: string;
  options: FilterOption[];
  selected: string[];
  onChange: (selected: string[]) => void;
  /** Only one value at a time (rendered as radios, with an "any" choice). */
  single?: boolean;
  anyLabel: string;
  clearLabel: string;
  /** "3 selected", in the page's language. */
  countLabel: (n: number) => string;
}

export default function FilterMenu({label, options, selected, onChange, single = false, anyLabel, clearLabel, countLabel}: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // Which end to land on when the list opens: 'last' after ArrowUp on the button.
  const landOn = useRef<'first' | 'last'>('first');
  const typed = useRef({text: '', at: 0});
  const id = useId();

  const choices = () => [...(panel.current?.querySelectorAll<HTMLInputElement>('input:not(:disabled)') ?? [])];

  // Opening puts focus in the list: on a ticked choice if there is one.
  useEffect(() => {
    if (!open) return;
    const all = choices();
    const target = landOn.current === 'last' ? all.at(-1) : (all.find((i) => i.checked) ?? all[0]);
    landOn.current = 'first';
    target?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const keys = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', keys);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', keys);
    };
  }, [open]);

  const chosen = options.filter((o) => selected.includes(o.value));
  // Name the choices while they fit; otherwise count them.
  const summary = chosen.length === 0 ? anyLabel : chosen.length <= 2 ? chosen.map((o) => o.label).join(', ') : countLabel(chosen.length);
  const toggle = (value: string, on: boolean) => {
    if (single) onChange(on ? [value] : []);
    else onChange(on ? [...selected, value] : selected.filter((v) => v !== value));
  };

  return (
    <div
      className="filter"
      ref={root}
      data-open={open || undefined}
      data-active={chosen.length > 0 || undefined}
      // Tabbing (or clicking) away closes the list.
      onBlur={(e) => {
        if (!root.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <span className="filter__label" id={`${id}-label`}>
        {label}
      </span>
      <button
        ref={button}
        type="button"
        className="filter__button"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        aria-labelledby={`${id}-label ${id}-value`}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          landOn.current = e.key === 'ArrowUp' ? 'last' : 'first';
          setOpen(true);
        }}
      >
        <span className="filter__value" id={`${id}-value`}>
          {summary}
        </span>
        <svg className="filter__chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <div
        ref={panel}
        className="filter__panel"
        id={`${id}-panel`}
        role="group"
        aria-labelledby={`${id}-label`}
        hidden={!open}
        onKeyDown={(e) => {
          if (e.altKey || e.ctrlKey || e.metaKey) return;
          const all = choices();
          const at = all.indexOf(document.activeElement as HTMLInputElement);
          if (at < 0) return;
          const go = (to: number) => {
            e.preventDefault();
            all[(to + all.length) % all.length]?.focus();
          };
          if (e.key === 'ArrowDown') go(at + 1);
          else if (e.key === 'ArrowUp') go(at - 1);
          else if (e.key === 'Home') go(0);
          else if (e.key === 'End') go(all.length - 1);
          else if (e.key === 'Enter') {
            // Enter ticks like Space does (natively it would do nothing).
            e.preventDefault();
            all[at]!.click();
          } else if (e.key.length === 1 && e.key !== ' ') {
            // Type-ahead: letters typed in quick succession form a prefix.
            const now = Date.now();
            typed.current = {text: now - typed.current.at < 700 ? typed.current.text + e.key : e.key, at: now};
            const prefix = typed.current.text.toLocaleLowerCase();
            const label = (i: HTMLInputElement) => i.closest('label')?.querySelector('.filter__text')?.textContent?.toLocaleLowerCase() ?? '';
            // Start after the current choice for a single letter, so repeats cycle.
            const order = [...all.slice(at + (prefix.length === 1 ? 1 : 0)), ...all.slice(0, at + (prefix.length === 1 ? 1 : 0))];
            const hit = order.find((i) => label(i).startsWith(prefix));
            if (hit) {
              e.preventDefault();
              hit.focus();
            }
          }
        }}
      >
        <ul className="filter__options">
          {single && (
            <li>
              <label className="filter__option">
                <input type="radio" name={id} checked={chosen.length === 0} onChange={() => onChange([])} />
                <span className="filter__mark" aria-hidden="true" />
                <span className="filter__text">{anyLabel}</span>
              </label>
            </li>
          )}
          {options.map((o) => (
            <li key={o.value}>
              <label className="filter__option" data-disabled={o.disabled || undefined}>
                <input
                  type={single ? 'radio' : 'checkbox'}
                  name={single ? id : undefined}
                  checked={selected.includes(o.value)}
                  disabled={o.disabled}
                  onChange={(e) => toggle(o.value, e.target.checked)}
                />
                <span className="filter__mark" aria-hidden="true" />
                <span className="filter__text">{o.label}</span>
                <span className="filter__count">({o.count})</span>
              </label>
            </li>
          ))}
        </ul>
        {!single && chosen.length > 0 && (
          <button type="button" className="filter__clear" onClick={() => onChange([])}>
            {clearLabel}
          </button>
        )}
      </div>
    </div>
  );
}
