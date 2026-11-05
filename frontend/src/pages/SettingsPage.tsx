import { Moon, Sun, Type } from 'lucide-react'
import './SettingsPage.css'

type SettingsPageProps = {
  dark: boolean
  setDark: (value: boolean) => void
  fontFamily: string
  setFontFamily: (value: string) => void
}

const fonts = [
  { name: 'DM Sans', description: 'Equilibrada e moderna' },
  { name: 'Manrope', description: 'Geométrica e expressiva' },
  { name: 'Inter', description: 'Neutra e funcional' },
  { name: 'Space Grotesk', description: 'Contemporânea e técnica' },
  { name: 'Segoe UI', description: 'Nativa do Windows' },
  { name: 'Aptos', description: 'Clara e discreta' },
  { name: 'Georgia', description: 'Serifada e clássica' },
  { name: 'Consolas', description: 'Monoespaçada' },
]

function SettingsPage({ dark, setDark, fontFamily, setFontFamily }: SettingsPageProps) {
  return (
    <section className="settings-page">
      <header className="settings-page-header">
        <div>
          <h1>Definições</h1>
          <p>Personaliza a aparência da aplicação.</p>
        </div>
      </header>

      <div className="settings-content">
        <section className="settings-section">
          <div className="settings-section-heading">
            <div className="settings-section-icon"><Sun size={18} /></div>
            <div>
              <h2>Aparência</h2>
              <p>Controla o aspeto visual do GDPR-Chat.</p>
            </div>
          </div>

          <div className="settings-option">
            <div className="settings-option-copy">
              <strong>Tema</strong>
              <span>Escolhe entre o tema claro e escuro.</span>
            </div>
            <div className="theme-options">
              <button className={!dark ? 'selected' : ''} onClick={() => setDark(false)} type="button">
                <Sun size={16} /> Claro
              </button>
              <button className={dark ? 'selected' : ''} onClick={() => setDark(true)} type="button">
                <Moon size={16} /> Escuro
              </button>
            </div>
          </div>

          <div className="settings-font-heading">
            <div className="settings-option-copy">
              <strong>Tipo de letra</strong>
              <span>Seleciona a fonte usada na interface.</span>
            </div>
            <Type size={18} />
          </div>
          <div className="font-options">
            {fonts.map((font) => (
              <button
                type="button"
                key={font.name}
                className={'font-option ' + (fontFamily === font.name ? 'selected' : '')}
                onClick={() => setFontFamily(font.name)}
              >
                <span className="font-option-preview" style={{ fontFamily: font.name }}>Aa</span>
                <span className="font-option-copy">
                  <strong>{font.name}</strong>
                  <small>{font.description}</small>
                </span>
                <span className="font-option-radio" />
              </button>
            ))}
          </div>
        </section>
      </div>
    </section>
  )
}

export default SettingsPage
