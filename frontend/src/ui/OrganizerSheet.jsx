import { ChevronRight, FlaskConical, Split, TriangleAlert } from 'lucide-react'
import { useI18n } from '../i18n/I18nContext.jsx'
import Sheet from './Sheet.jsx'

// Menu with the tools of the organizer
export default function OrganizerSheet({ onWhatIf, onBalance, onIncident, onClose }) {
  const { t } = useI18n()

  const tools = [
    { icon: FlaskConical, title: 'organizer.whatif', sub: 'organizer.whatif_sub', onClick: onWhatIf },
    { icon: Split, title: 'balance.open', sub: 'organizer.balance_sub', onClick: onBalance },
    { icon: TriangleAlert, title: 'evac.demo_start', sub: 'organizer.incident_sub', onClick: onIncident },
  ]

  return (
    <Sheet onClose={onClose}>

      <h2 className="mb-3 pr-10 text-xl font-extrabold">{t('organizer.title')}</h2>

      <div className="space-y-2 pb-1">
        {tools.map((tool) => (
          <button key={tool.title} onClick={tool.onClick} className="flex w-full items-center gap-3 rounded-2xl border border-gray-100 bg-white p-3 text-left shadow-sm transition-all hover:bg-gray-50 active:scale-[0.98]">

            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-violet-50 text-brand-purple">
              <tool.icon size={22} strokeWidth={1.8} />
            </span>

            <span className="min-w-0 flex-1">
              <span className="block font-bold text-gray-900">{t(tool.title)}</span>
              <span className="block text-xs text-gray-500">{t(tool.sub)}</span>
            </span>

            <ChevronRight size={16} className="shrink-0 text-gray-400" />

          </button>
        ))}
      </div>

    </Sheet>
  )
}
