// Small "17 min / queue" box used in stand and navigation cards.
export default function Stat({ value, label, tone = 'gray' }) {
  const tones = {
    gray: 'bg-gray-50 text-gray-900',
    red: 'bg-red-50 text-red-600',
    green: 'bg-green-50 text-green-700',
    pink: 'bg-pink-50 text-pink-600',
  }
  return (
    <div className={`flex-1 rounded-2xl px-3 py-2 text-center ${tones[tone]}`}>
      <div className="text-lg font-extrabold">{value}</div>
      <div className="text-xs opacity-70">{label}</div>
    </div>
  )
}
