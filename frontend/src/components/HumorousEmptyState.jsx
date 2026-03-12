export default function HumorousEmptyState({ title, subtitle, note = '' }) {
  return (
    <div className="crm-fun-empty">
      <svg
        viewBox="0 0 240 150"
        className="crm-fun-empty-illustration"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="crm-fun-empty-folder-fill" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="rgba(87,157,255,0.2)" />
            <stop offset="100%" stopColor="rgba(87,157,255,0.08)" />
          </linearGradient>
        </defs>

        <path
          d="M34 52h58l11-12h30c8 0 14 6 14 14v2H34z"
          className="crm-fun-empty-tab"
        />
        <rect
          x="24"
          y="52"
          width="192"
          height="78"
          rx="14"
          className="crm-fun-empty-folder"
        />
        <rect
          x="24"
          y="52"
          width="192"
          height="78"
          rx="14"
          fill="url(#crm-fun-empty-folder-fill)"
        />

        <circle cx="98" cy="86" r="4.2" className="crm-fun-empty-face" />
        <circle cx="142" cy="86" r="4.2" className="crm-fun-empty-face" />
        <path
          d="M92 106c6 7 14 10 28 10s22-3 28-10"
          className="crm-fun-empty-smile"
        />

        <path d="M171 49c10-1 16 3 18 10" className="crm-fun-empty-zzz" />
        <path d="M184 38c9-1 14 3 16 9" className="crm-fun-empty-zzz" />
        <path d="M197 28c7-1 12 2 13 7" className="crm-fun-empty-zzz" />
      </svg>

      <p className="crm-table-empty-title">{title}</p>
      <p className="crm-table-empty-sub">{subtitle}</p>
      {note ? <p className="crm-fun-empty-note">{note}</p> : null}
    </div>
  );
}
