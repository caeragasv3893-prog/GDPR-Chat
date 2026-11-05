import { useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Archive, Bell, CheckCheck, ChevronDown, CircleHelp, FileText, LockKeyhole,
  MessageCircle, MoreHorizontal, Paperclip, PanelRight, Plus, Search, Send,
  Settings2, ShieldAlert, ShieldCheck, Smile, Sun, Moon, Users, X, Minus, Square,
} from 'lucide-react'
import './App.css'

type Message = { id: number; author: string; initials: string; time: string; text: string; own?: boolean }
type Conversation = {
  id: number; name: string; initials: string; detail: string; time: string; preview: string
  unread?: number; online?: boolean; group?: boolean; messages: Message[]
}

declare global {
  interface Window {
    electronAPI?: {
      minimize: () => void
      toggleMaximize: () => void
      close: () => void
      isMaximized: () => Promise<boolean>
    }
  }
}

const initialConversations: Conversation[] = [
  {
    id: 1, name: 'Equipa de projeto', initials: 'EP', detail: 'Grupo · 4 membros',
    time: '14:32', preview: 'Já terminei a primeira versão.', unread: 2, group: true,
    messages: [
      { id: 1, author: 'Marta Costa', initials: 'MC', time: '14:18', text: 'Consegui organizar a estrutura inicial do projeto. Podemos rever a parte das mensagens?' },
      { id: 2, author: 'Tiago Martins', initials: 'TM', time: '14:21', text: 'Sim. Também estive a ver como vamos apresentar os alertas de privacidade.' },
      { id: 3, author: 'Tu', initials: 'EU', time: '14:25', text: 'A ideia é que sejam claros, mas sem interromper constantemente a conversa.', own: true },
      { id: 4, author: 'Marta Costa', initials: 'MC', time: '14:32', text: 'Já terminei a primeira versão. Está pronta para analisarmos.' },
    ],
  },
  {
    id: 2, name: 'Marta Costa', initials: 'MC', detail: 'Disponível', time: '13:56',
    preview: 'Envio-te os apontamentos daqui a pouco.', online: true,
    messages: [
      { id: 1, author: 'Marta Costa', initials: 'MC', time: '13:48', text: 'Já tenho os apontamentos da reunião.' },
      { id: 2, author: 'Tu', initials: 'EU', time: '13:52', text: 'Ótimo. Podes partilhar aqui quando estiverem prontos?', own: true },
      { id: 3, author: 'Marta Costa', initials: 'MC', time: '13:56', text: 'Envio-te os apontamentos daqui a pouco.' },
    ],
  },
  {
    id: 3, name: 'Tiago Martins', initials: 'TM', detail: 'Visto há 12 min', time: '12:41',
    preview: 'Faz sentido. Vamos por aí.',
    messages: [
      { id: 1, author: 'Tu', initials: 'EU', time: '12:37', text: 'Podemos separar a deteção da decisão de bloqueio.', own: true },
      { id: 2, author: 'Tiago Martins', initials: 'TM', time: '12:41', text: 'Faz sentido. Vamos por aí.' },
    ],
  },
  {
    id: 4, name: 'Notas e referências', initials: 'NR', detail: 'Só tu', time: 'Ontem',
    preview: 'Documento de requisitos atualizado.',
    messages: [{ id: 1, author: 'Tu', initials: 'EU', time: 'Ontem', text: 'Documento de requisitos atualizado.', own: true }],
  },
]

const navigation = [
  { label: 'Mensagens', icon: MessageCircle },
  { label: 'Contactos', icon: Users },
  { label: 'Arquivo', icon: Archive },
]

function App() {
  const [conversations, setConversations] = useState(initialConversations)
  const [activeId, setActiveId] = useState(1)
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState('')
  const [privacyOpen, setPrivacyOpen] = useState(true)
  const [dark, setDark] = useState(true)
  const [activeNav, setActiveNav] = useState('Mensagens')
  const [maximized, setMaximized] = useState(false)

  const activeConversation = conversations.find((item) => item.id === activeId) ?? conversations[0]
  const filteredConversations = useMemo(
    () => conversations.filter((item) =>
      item.name.toLowerCase().includes(search.toLowerCase()) ||
      item.preview.toLowerCase().includes(search.toLowerCase()),
    ),
    [conversations, search],
  )

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    window.electronAPI?.isMaximized().then(setMaximized).catch(() => undefined)
  }, [dark])

  const sendMessage = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const text = draft.trim()
    if (!text) return
    const newMessage: Message = {
      id: Date.now(), author: 'Tu', initials: 'EU',
      time: new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }),
      text, own: true,
    }
    setConversations((current) => current.map((item) =>
      item.id === activeId
        ? { ...item, preview: text, time: 'Agora', messages: [...item.messages, newMessage] }
        : item,
    ))
    setDraft('')
  }

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      event.currentTarget.form?.requestSubmit()
    }
  }

  return (
    <main className="app-shell">
      <header className="window-bar">
        <div className="window-brand">
          <div className="brand-mark"><ShieldCheck size={15} strokeWidth={2.2} /></div>
          <span>GDPR<span className="brand-divider">/</span>Chat</span>
          <span className="window-context">Workspace</span>
        </div>
        <div className="window-drag" />
        <div className="window-actions">
          <button aria-label="Minimizar" onClick={() => window.electronAPI?.minimize()}><Minus size={14} /></button>
          <button aria-label="Maximizar" onClick={() => { window.electronAPI?.toggleMaximize(); setMaximized(!maximized) }}><Square size={11} /></button>
          <button className="window-close" aria-label="Fechar" onClick={() => window.electronAPI?.close()}><X size={15} /></button>
        </div>
      </header>

      <div className="workspace-topbar">
        <div className="topbar-heading">
          <div className="eyebrow">ESPAÇO DE TRABALHO</div>
          <button className="workspace-switcher">GDPR Project <ChevronDown size={14} /></button>
        </div>
        <div className="topbar-center">
          <div className="global-search"><Search size={16} /><span>Pesquisar em tudo</span><kbd>Ctrl K</kbd></div>
        </div>
        <div className="topbar-tools">
          <button className="icon-button" aria-label="Alternar tema" onClick={() => setDark(!dark)}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
          <button className="icon-button notification-button" aria-label="Notificações"><Bell size={17} /><i /></button>
          <div className="profile-avatar">BS</div>
        </div>
      </div>

      <div className="workspace-body">
        <aside className="app-rail">
          <div className="rail-top">
            {navigation.map(({ label, icon: Icon }) => (
              <button key={label} className={'rail-item ' + (activeNav === label ? 'selected' : '')} onClick={() => setActiveNav(label)} title={label}>
                <Icon size={19} strokeWidth={1.8} /><span>{label}</span>
              </button>
            ))}
            <div className="rail-separator" />
            <button className={'rail-item ' + (activeNav === 'Definições' ? 'selected' : '')} title="Definições" onClick={() => setActiveNav('Definições')}><Settings2 size={19} /><span>Definições</span></button>
          </div>
          <div className="rail-bottom">
            <button className="rail-item" title="Ajuda"><CircleHelp size={19} /><span>Ajuda</span></button>
            <div className="rail-user">BS<span className="presence-dot" /></div>
          </div>
        </aside>

        <section className="conversation-panel">
          <div className="conversation-heading">
            <div><div className="eyebrow">COMUNICAÇÃO</div><h1>{activeNav === 'Mensagens' ? 'Mensagens' : activeNav}</h1></div>
            <button className="new-chat-button" aria-label="Nova conversa"><Plus size={17} /></button>
          </div>
          <div className="conversation-search">
            <Search size={15} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Procurar conversa" />
            <kbd>/</kbd>
          </div>
          <div className="conversation-section-label"><span>RECENTES</span><button aria-label="Mais opções"><MoreHorizontal size={17} /></button></div>
          <div className="conversation-list">
            {filteredConversations.map((conversation) => (
              <button key={conversation.id} className={'conversation-item ' + (activeId === conversation.id ? 'active' : '')} onClick={() => setActiveId(conversation.id)}>
                <div className={'conversation-avatar avatar-' + conversation.id}>
                  {conversation.initials}
                  {conversation.online && <i className="presence-dot" />}
                </div>
                <div className="conversation-copy">
                  <div className="conversation-line"><strong>{conversation.name}</strong><time>{conversation.time}</time></div>
                  <p>{conversation.preview}</p>
                </div>
                {conversation.unread && <span className="unread-count">{conversation.unread}</span>}
              </button>
            ))}
            {filteredConversations.length === 0 && <div className="empty-search">Nenhuma conversa encontrada.</div>}
          </div>
          <div className="conversation-footer">
            <div className="secure-indicator"><LockKeyhole size={14} /><span>Ligação protegida</span></div>
            <span className="connection-state"><i /> Local</span>
          </div>
        </section>

        <section className="chat-workspace">
          <div className="chat-header">
            <div className="chat-person">
              <div className={'conversation-avatar avatar-' + activeConversation.id}>{activeConversation.initials}</div>
              <div><h2>{activeConversation.name}</h2><p>{activeConversation.detail}</p></div>
            </div>
            <div className="chat-header-actions">
              <button className={'icon-button ' + (privacyOpen ? 'pressed' : '')} onClick={() => setPrivacyOpen(!privacyOpen)} aria-label="Alternar painel de privacidade"><PanelRight size={18} /></button>
              <button className="icon-button" aria-label="Mais opções"><MoreHorizontal size={19} /></button>
            </div>
          </div>

          <div className="chat-scroll-area">
            <div className="conversation-intro">
              <div className="intro-avatar">{activeConversation.initials}</div>
              <h3>{activeConversation.name}</h3>
              <p>{activeConversation.detail} · Esta é a conversa contigo.</p>
              <div className="intro-rule"><span>HOJE</span></div>
            </div>
            <div className="message-list">
              <AnimatePresence initial={false}>
                {activeConversation.messages.map((message) => (
                  <motion.article key={message.id} className={'message-row ' + (message.own ? 'own-message' : '')} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
                    <div className={'message-avatar avatar-' + (message.initials === 'EU' ? 'self' : message.initials === 'MC' ? '2' : '3')}>{message.initials}</div>
                    <div className="message-content">
                      <div className="message-meta"><strong>{message.author}</strong><time>{message.time}</time></div>
                      <p>{message.text}</p>
                    </div>
                    {message.own && <CheckCheck className="message-read" size={14} />}
                  </motion.article>
                ))}
              </AnimatePresence>
            </div>
          </div>

          <div className="composer-wrap">
            <form className="message-composer" onSubmit={sendMessage}>
              <textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={handleComposerKeyDown} placeholder={'Enviar mensagem a ' + activeConversation.name + '...'} rows={1} />
              <div className="composer-toolbar">
                <div className="composer-tools">
                  <button type="button" aria-label="Anexar ficheiro"><Paperclip size={17} /></button>
                  <button type="button" aria-label="Inserir emoji"><Smile size={17} /></button>
                  <span className="composer-hint">Enter para enviar · Shift + Enter para nova linha</span>
                </div>
                <button className="send-button" type="submit" disabled={!draft.trim()} aria-label="Enviar mensagem"><Send size={16} /></button>
              </div>
            </form>
            <div className="composer-footnote"><LockKeyhole size={12} /> As mensagens são analisadas de acordo com as regras de privacidade configuradas.</div>
          </div>
        </section>

        <AnimatePresence>
          {privacyOpen && (
            <motion.aside className="privacy-panel" initial={{ width: 0, opacity: 0 }} animate={{ width: 286, opacity: 1 }} exit={{ width: 0, opacity: 0 }} transition={{ duration: 0.22, ease: 'easeInOut' }}>
              <div className="privacy-inner">
                <div className="privacy-heading">
                  <div><div className="eyebrow">CENTRO DE CONTROLO</div><h2>Privacidade</h2></div>
                  <button className="icon-button" onClick={() => setPrivacyOpen(false)} aria-label="Fechar painel"><X size={16} /></button>
                </div>
                <div className="privacy-status-card">
                  <div className="privacy-status-icon"><ShieldCheck size={20} /></div>
                  <div><strong>Proteção ativa</strong><span>Monitorização local de demonstração</span></div><i />
                </div>
                <div className="privacy-block">
                  <div className="privacy-block-title"><span>ESTA CONVERSA</span><button><MoreHorizontal size={16} /></button></div>
                  <div className="privacy-stat"><span>Mensagens</span><strong>{activeConversation.messages.length}</strong></div>
                  <div className="privacy-stat"><span>Participantes</span><strong>{activeConversation.group ? '4' : '2'}</strong></div>
                  <div className="privacy-stat"><span>Encriptação</span><strong className="status-neutral">Por configurar</strong></div>
                </div>
                <div className="privacy-block">
                  <div className="privacy-block-title"><span>REGRAS DE PROTEÇÃO</span></div>
                  <div className="rule-row"><div className="rule-icon"><span className="at-sign">@</span></div><div><strong>Dados pessoais</strong><span>Deteção de padrões</span></div><span className="rule-state">Preparado</span></div>
                  <div className="rule-row"><div className="rule-icon"><FileText size={15} /></div><div><strong>Registo de eventos</strong><span>Histórico de alertas</span></div><span className="rule-state">Preparado</span></div>
                </div>
                <div className="privacy-note"><LockKeyhole size={15} /><p>Este painel é uma pré-visualização da experiência. A deteção real será ligada ao servidor Python.</p></div>
                <button className="privacy-settings-button"><Settings2 size={15} /> Configurar privacidade <ChevronDown size={13} /></button>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>
    </main>
  )
}

export default App
