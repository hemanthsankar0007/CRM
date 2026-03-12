const toneClasses = {
  default: 'bg-slate-100/80 text-slate-700 border border-slate-200/70',
  success: 'bg-emerald-100/70 text-emerald-700 border border-emerald-200/70',
  warning: 'bg-amber-100/65 text-amber-700 border border-amber-200/70',
  info: 'bg-sky-100/65 text-sky-700 border border-sky-200/70',
  danger: 'bg-rose-100/65 text-rose-700 border border-rose-200/70',
};

export default function Badge({ children, tone = 'default' }) {
  return (
    <span
      className={`animate-badge-in inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${
        toneClasses[tone] || toneClasses.default
      }`}
    >
      {children}
    </span>
  );
}
