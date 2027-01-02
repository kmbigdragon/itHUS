import { useId, type ReactNode } from "react";

type Option<T extends string> = { value: T; label: string; disabled?: boolean };

/** Nhóm nút chọn một. Bên trong là radio thật nên dùng được bằng phím mũi tên. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="min-w-0 max-w-full overflow-x-auto rounded-lg border border-primary/40 bg-surface dark:border-primary/20 p-0.5">
      <legend className="sr-only">{label}</legend>
      <div className="flex w-max">
        {options.map((o) => (
          <label
            key={o.value}
            className={`cursor-pointer rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors has-focus-visible:outline-2 has-focus-visible:outline-secondary ${
              o.disabled
                ? "cursor-not-allowed text-primary/30"
                : value === o.value
                  ? "bg-band font-medium text-base dark:bg-accent dark:text-on-accent"
                  : "text-primary/70 hover:bg-accent/15 hover:text-primary"
            }`}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              disabled={o.disabled}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
  className = "",
}: {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <label className={`inline-flex min-w-0 items-center gap-2 text-sm ${className}`}>
      <span className="shrink-0 text-primary/75">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="min-w-0 flex-1 cursor-pointer truncate rounded-lg border border-primary/40 bg-surface dark:border-primary/20 px-2.5 py-2 text-primary hover:border-accent"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function SmallButton({
  children,
  onClick,
  pressed,
}: {
  children: ReactNode;
  onClick: () => void;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-primary/40 bg-surface dark:border-primary/20 px-2.5 py-1.5 text-sm text-primary/70 transition-colors hover:border-accent hover:bg-accent/10 hover:text-primary"
    >
      {children}
    </button>
  );
}
