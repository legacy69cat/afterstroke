"use client";

import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { Icon, IconName } from "./icons";

export function Button({
  variant = "primary",
  icon,
  loading,
  children,
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "quiet" | "danger";
  icon?: IconName;
  loading?: boolean;
}) {
  return (
    <button type={type} className={`button button--${variant} ${className}`} disabled={loading || props.disabled} {...props}>
      {loading ? <span className="spinner" aria-hidden="true" /> : icon ? <Icon name={icon} /> : null}
      <span>{loading ? "Подождите…" : children}</span>
    </button>
  );
}

export function IconButton({
  label,
  icon,
  variant = "quiet",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  icon: IconName;
  variant?: "quiet" | "danger";
}) {
  return (
    <button className={`icon-button icon-button--${variant}`} aria-label={label} title={label} {...props}>
      <Icon name={icon} />
    </button>
  );
}

export function Field({
  label,
  hint,
  error,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }) {
  const id = props.id ?? props.name;
  return (
    <label className="field" htmlFor={id}>
      <span className="field__label">{label}</span>
      <input id={id} aria-invalid={Boolean(error)} aria-describedby={hint || error ? `${id}-help` : undefined} {...props} />
      {(hint || error) && <span id={`${id}-help`} className={error ? "field__error" : "field__hint"}>{error ?? hint}</span>}
    </label>
  );
}

export function SelectField({
  label,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string; children: ReactNode }) {
  const id = props.id ?? props.name;
  return (
    <label className="field" htmlFor={id}>
      <span className="field__label">{label}</span>
      <select id={id} {...props}>{children}</select>
    </label>
  );
}

export function CheckboxField({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="checkbox-field">
      <input type="checkbox" {...props} />
      <span>{label}</span>
    </label>
  );
}

export function StatusBadge({
  tone = "neutral",
  children
}: {
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
  children: ReactNode;
}) {
  return <span className={`status-badge status-badge--${tone}`}><span aria-hidden="true" />{children}</span>;
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const safeValue = Math.max(0, Math.min(100, value));
  return (
    <div className="progress-block">
      <div className="progress-block__label"><span>{label}</span><strong>{safeValue}%</strong></div>
      <div className="progress-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={safeValue}>
        <span style={{ width: `${safeValue}%` }} />
      </div>
    </div>
  );
}

export function Tabs({
  items,
  active,
  onChange,
  label
}: {
  items: { id: string; label: string }[];
  active: string;
  onChange: (id: string) => void;
  label: string;
}) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {items.map((item) => (
        <button key={item.id} role="tab" aria-selected={active === item.id} onClick={() => onChange(item.id)}>
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function SegmentedControl({
  items,
  active,
  onChange,
  label
}: {
  items: { id: string; label: string }[];
  active: string;
  onChange: (id: string) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {items.map((item) => (
        <button key={item.id} aria-pressed={active === item.id} onClick={() => onChange(item.id)}>{item.label}</button>
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon: IconName; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <span className="empty-state__icon"><Icon name={icon} /></span>
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function ErrorState({ title = "Не удалось загрузить данные", description, onRetry }: { title?: string; description: string; onRetry?: () => void }) {
  return (
    <div className="error-state" role="alert">
      <Icon name="warning" />
      <div><h2>{title}</h2><p>{description}</p></div>
      {onRetry && <Button variant="secondary" onClick={onRetry}>Повторить</Button>}
    </div>
  );
}

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return <div className="skeleton" aria-label="Загрузка" aria-busy="true">{Array.from({ length: lines }, (_, index) => <span key={index} />)}</div>;
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="page-header__description">{description}</p>}
      </div>
      {actions && <div className="page-header__actions">{actions}</div>}
    </header>
  );
}

export function InlineNotice({ tone = "info", children }: { tone?: "info" | "warning" | "danger"; children: ReactNode }) {
  return <div className={`inline-notice inline-notice--${tone}`}><Icon name={tone === "info" ? "assessment" : "warning"} /><div>{children}</div></div>;
}

export function Metric({ label, value, detail, tone }: { label: string; value: ReactNode; detail?: string; tone?: "success" | "warning" }) {
  return <div className={`metric-line ${tone ? `metric-line--${tone}` : ""}`}><span>{label}</span><strong>{value}</strong>{detail && <small>{detail}</small>}</div>;
}

export function TrendChart({ compact = false }: { compact?: boolean }) {
  return (
    <figure className={`trend-chart ${compact ? "trend-chart--compact" : ""}`}>
      <svg viewBox="0 0 640 210" role="img" aria-labelledby="trend-title trend-desc" preserveAspectRatio="none">
        <title id="trend-title">Динамика регулярности занятий</title>
        <desc id="trend-desc">Регулярность выросла с 45 до 78 процентов за четыре недели, с небольшим снижением на третьей неделе.</desc>
        <g className="chart-grid"><path d="M40 30H620M40 85H620M40 140H620M40 195H620"/></g>
        <path className="chart-baseline" d="M40 118H620"/>
        <path className="chart-area" d="M40 163 C120 155 145 130 205 136 S300 94 365 106 S470 82 620 48 L620 195 L40 195Z"/>
        <path className="chart-line" d="M40 163 C120 155 145 130 205 136 S300 94 365 106 S470 82 620 48"/>
        {[["40","163"],["205","136"],["365","106"],["620","48"]].map(([cx, cy]) => <circle key={cx} cx={cx} cy={cy} r="5" />)}
        <path className="chart-marker" d="M365 30V195"/>
      </svg>
      {!compact && <figcaption><span><i className="legend-current" />Текущая динамика</span><span><i className="legend-baseline" />Личная точка отсчёта</span><span><i className="legend-marker" />Усталость выше обычной</span></figcaption>}
    </figure>
  );
}
