import { Lock } from 'lucide-react';

export default function LockedFeatureBadge({ message }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700"
      title={message}
    >
      <Lock size={12} /> Locked
    </span>
  );
}
