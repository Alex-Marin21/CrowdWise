import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/archivo/wdth.css'
import './command.css'
import { I18nProvider } from '../i18n/I18nContext.jsx'
import CommandCenter from './CommandCenter.jsx'

if (import.meta.env.DEV && window.location.search === '?bake') {
  Promise.all([import('./map/bake.js'), import('@shared/zones.json')]).then(([m, file]) => m.bakePage(file.default.zones))
} else {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <I18nProvider>
        <CommandCenter />
      </I18nProvider>
    </StrictMode>,
  )
}
