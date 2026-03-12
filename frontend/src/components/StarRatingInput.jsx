import { Star } from 'lucide-react';

export default function StarRatingInput({ value = 0, onChange, readOnly = false, size = 16 }) {
  return (
    <div className="inline-flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((score) => {
        const filled = score <= value;
        return (
          <button
            key={score}
            type="button"
            className={`rounded-md p-0.5 transition ${
              readOnly ? 'cursor-default' : 'hover:bg-amber-50'
            } ${filled ? 'text-amber-500' : 'text-slate-300'}`}
            onClick={() => !readOnly && onChange?.(score)}
            aria-label={`Set score ${score}`}
            disabled={readOnly}
          >
            <Star size={size} fill={filled ? 'currentColor' : 'none'} />
          </button>
        );
      })}
    </div>
  );
}
