const TONES = {
  gray: 'border-gray-100 bg-gray-50 text-gray-700',
  red: 'border-red-100 bg-red-50 text-red-600',
  green: 'border-green-100 bg-green-50 text-green-700',
  amber: 'border-amber-100 bg-amber-50 text-amber-700',
  pink: 'border-pink-100 bg-pink-50 text-pink-600',
  purple: 'border-violet-100 bg-violet-50 text-violet-700',
}

export default function Stat({ value, label, tone = 'gray', icon: Icon }) {
  return (
    <div className={`flex min-w-0 flex-1 flex-col items-center justify-center rounded-2xl border px-2 py-3 text-center ${TONES[tone] ?? TONES.gray}`}>
      {Icon && <Icon size={18} className="mb-1.5" />}

      <div className="text-lg font-extrabold tabular-nums">
        {value}
      </div>

      <div className="mt-0.5 text-xs font-medium opacity-80">
        {label}
      </div>
    </div>
  )
}