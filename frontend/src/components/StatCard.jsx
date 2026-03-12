import { ArrowUpRight } from 'lucide-react';
import Card from './Card';

export default function StatCard({ label, value, hint, tone = 'text-sky-600' }) {
  return (
    <Card className="soft-hover animate-rise">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
          <p className={`mt-2 text-xs font-semibold ${tone}`}>{hint}</p>
        </div>
        <span className="rounded-lg bg-slate-100 p-2 text-slate-500">
          <ArrowUpRight size={16} />
        </span>
      </div>
    </Card>
  );
}
