import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Archive, CheckCheck, ChevronDown, CircleHelp, FileText, MessageCircle,
  MoreHorizontal, Paperclip, PanelRight, Plus, Search, Send, Settings2,
  ShieldCheck, Smile, Users, X, Minus, Square, UserRound, Pin, Info, Reply,
} from 'lucide-react'
import './App.css'
import SettingsPage from './pages/SettingsPage'
import PageTransition from './components/PageTransition'
import EntranceAnimation from './components/EntranceAnimation'
import FloatingMenu from './components/FloatingMenu'

type Reaction = { emoji: string; count: number; reactedByMe: boolean }
type Message = { id: number; author: string; initials: string; time: string; text: string; own?: boolean; replyTo?: { author: string; text: string }; reactions?: Reaction[] }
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
      connectChat: () => Promise<void>
      sendChat: (text: string) => Promise<boolean>
      onChatStatus: (callback: (status: string) => void) => () => void
      onChatMessage: (callback: (text: string) => void) => () => void
    }
  }
}

const generalChatId = 0
let nextChatMessageId = 0

const initialConversations: Conversation[] = [
  {
    id: generalChatId, name: 'Chat geral', initials: 'CG',
    detail: 'Servidor local', time: '', preview: '', group: true, messages: [],
  },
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

const emojiChoices = ['😀', '😂', '🥹', '😍', '🤔', '😎', '😭', '😮', '👍', '👎', '❤️', '🔥', '🎉', '👏', '🙏', '💯', '✅', '👀', '🚀', '✨']

const navigation = [
  { label: 'Mensagens', icon: MessageCircle },
  { label: 'Contactos', icon: Users },
  { label: 'Arquivo', icon: Archive },
]

function App() {
  const [conversations, setConversations] = useState(initialConversations)
  const [activeId, setActiveId] = useState(generalChatId)
  const [chatStatus, setChatStatus] = useState('Desligado')
  const [chatError, setChatError] = useState('')
  const [archivedIds, setArchivedIds] = useState<number[]>([])
  const [pinnedIds, setPinnedIds] = useState<number[]>([])
  const [search, setSearch] = useState('')
  const [conversationSearchOpen, setConversationSearchOpen] = useState(false)
  const [messageSearch, setMessageSearch] = useState('')
  const [draft, setDraft] = useState('')
  const [replyTo, setReplyTo] = useState<Message | null>(null)
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false)
  const [reactionPickerFor, setReactionPickerFor] = useState<number | null>(null)
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const [dark, setDark] = useState(() => localStorage.getItem('gdpr-chat-theme') === 'dark')
  const [activeNav, setActiveNav] = useState('Mensagens')
  const [maximized, setMaximized] = useState(false)
  const [fontFamily, setFontFamily] = useState(() => localStorage.getItem('gdpr-chat-font') || 'DM Sans')
  const chatScrollRef = useRef<HTMLDivElement>(null)
  const stickToBottomRef = useRef(true)
  const previousActiveIdRef = useRef(activeId)

  const activeConversation = conversations.find((item) => item.id === activeId) ?? conversations[0]
  const visibleMessages = activeConversation.messages.filter((message) => message.text.toLowerCase().includes(messageSearch.toLowerCase()) || message.author.toLowerCase().includes(messageSearch.toLowerCase()))
  const filteredConversations = useMemo(() => conversations
    .filter((item) => activeNav === 'Arquivo' ? archivedIds.includes(item.id) : !archivedIds.includes(item.id))
    .filter((item) => item.name.toLowerCase().includes(search.toLowerCase()) || item.preview.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => Number(pinnedIds.includes(b.id)) - Number(pinnedIds.includes(a.id))),
    [conversations, search, activeNav, archivedIds, pinnedIds],
  )

  useEffect(() => {
    const api = window.electronAPI
    if (!api) return

    const stopStatus = api.onChatStatus(setChatStatus)
    const stopMessages = api.onChatMessage((text) => {
      const message: Message = {
        id: ++nextChatMessageId, author: 'Chat', initials: 'CG', text,
        time: new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }),
      }
      setConversations((current) => current.map((item) => item.id === generalChatId
        ? { ...item, preview: text, time: 'Agora', messages: [...item.messages, message] }
        : item))
    })
    api.connectChat().catch(() => setChatStatus('Desligado'))
    return () => {
      stopStatus()
      stopMessages()
    }
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.setItem('gdpr-chat-theme', dark ? 'dark' : 'light')
    window.electronAPI?.isMaximized().then(setMaximized).catch(() => undefined)
  }, [dark])

  useEffect(() => {
    document.documentElement.style.setProperty('--app-font', '"' + fontFamily + '"')
    localStorage.setItem('gdpr-chat-font', fontFamily)
  }, [fontFamily])

  useLayoutEffect(() => {
    const element = chatScrollRef.current
    if (!element) return
    const conversationChanged = previousActiveIdRef.current !== activeId
    if (conversationChanged || stickToBottomRef.current) element.scrollTop = element.scrollHeight
    previousActiveIdRef.current = activeId
  }, [activeId, activeConversation.messages.length])

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    let text = draft.trim()
    if (!text) return
    if (activeId === generalChatId) {
      setChatError('')
      text = text.replace(/[\r\n]+/g, ' ')
      if (text === 'exit') {
        setChatError('Para sair do chat, fecha a janela.')
        return
      }
      if (!await window.electronAPI?.sendChat(text).catch(() => false)) {
        setChatError('Liga-te ao servidor para enviar mensagens.')
        return
      }
    }
    const newMessage: Message = {
      id: activeId === generalChatId ? ++nextChatMessageId : Date.now(), author: 'Tu', initials: 'EU',
      time: new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }),
      text, own: true,
      ...(replyTo ? { replyTo: { author: replyTo.author, text: replyTo.text } } : {}),
    }
    setConversations((current) => current.map((item) =>
      item.id === activeId
        ? { ...item, preview: text, time: 'Agora', messages: [...item.messages, newMessage] }
        : item,
    ))
    setDraft((current) => current === draft ? '' : current)
    setReplyTo(null)
    setEmojiPickerOpen(false)
  }

  const toggleReaction = (messageId: number, emoji: string) => {
    setConversations((current) => current.map((conversation) => conversation.id !== activeId ? conversation : {
      ...conversation,
      messages: conversation.messages.map((message) => {
        if (message.id !== messageId) return message
        const existing = message.reactions?.find((reaction) => reaction.emoji === emoji)
        let reactions: Reaction[]
        if (!existing) {
          reactions = [...(message.reactions ?? []), { emoji, count: 1, reactedByMe: true }]
        } else if (existing.reactedByMe) {
          reactions = message.reactions!.flatMap((reaction) => {
            if (reaction.emoji !== emoji) return [reaction]
            return reaction.count > 1
              ? [{ ...reaction, count: reaction.count - 1, reactedByMe: false }]
              : []
          })
        } else {
          reactions = message.reactions!.map((reaction) => reaction.emoji === emoji
            ? { ...reaction, count: reaction.count + 1, reactedByMe: true }
            : reaction)
        }
        return { ...message, reactions }
      }),
    }))
  }

  const insertEmoji = (emoji: string) => {
    if (reactionPickerFor !== null) {
      toggleReaction(reactionPickerFor, emoji)
      setReactionPickerFor(null)
      return
    }
    setDraft((current) => current + emoji)
    setEmojiPickerOpen(false)
  }

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      event.currentTarget.form?.requestSubmit()
    }
  }

  return (
    <EntranceAnimation>
      <main className="app-shell">
        <header className="window-bar">
          <div className="window-brand">
            <div className="brand-mark"><ShieldCheck size={15} strokeWidth={2.2} /></div>
            <span>GDPR<span className="brand-divider">/</span>Chat</span>
          </div>
          <div className="window-drag" />
          <div className="window-actions">
            <button aria-label="Minimizar" onClick={() => window.electronAPI?.minimize()}><Minus size={14} /></button>
            <button aria-label="Maximizar" onClick={() => { window.electronAPI?.toggleMaximize(); setMaximized(!maximized) }}><Square size={11} /></button>
            <button className="window-close" aria-label="Fechar" onClick={() => window.electronAPI?.close()}><X size={15} /></button>
          </div>
        </header>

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

          <PageTransition pageKey={activeNav}>
            {activeNav === 'Definições' ? (
              <SettingsPage dark={dark} setDark={setDark} fontFamily={fontFamily} setFontFamily={setFontFamily} />
            ) : (
              <div className="chat-view">
                <section className="conversation-panel">
                  <div className="conversation-heading">
                    <div><div className="eyebrow">ESPAÇO DE TRABALHO</div><h1>{activeNav === 'Mensagens' ? 'Mensagens' : activeNav}</h1></div>
                    <FloatingMenu align="right" className="new-chat-menu" trigger={<span className="new-chat-button"><Plus size={17} /></span>}>
                      <div className="menu-caption">NOVA CONVERSA</div>
                      <button className="floating-menu-item"><span className="menu-item-icon"><UserRound size={16} /></span><span><strong>Mensagem direta</strong><small>Conversar com uma pessoa</small></span></button>
                      <button className="floating-menu-item"><span className="menu-item-icon"><Users size={16} /></span><span><strong>Criar grupo</strong><small>Juntar várias pessoas</small></span></button>
                    </FloatingMenu>
                  </div>
                  <div className="conversation-search">
                    <Search size={15} />
                    <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Procurar conversa" />
                    <kbd>/</kbd>
                  </div>
                  <div className="conversation-list">
                    {filteredConversations.map((conversation) => (
                      <button key={conversation.id} className={'conversation-item ' + (activeId === conversation.id ? 'active' : '')} onClick={() => { setActiveId(conversation.id); setReplyTo(null); setEmojiPickerOpen(false); setReactionPickerFor(null); setConversations((current) => current.map((item) => item.id === conversation.id ? { ...item, unread: 0 } : item)) }}>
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
                  <div className="conversation-panel-footer"><span className="footer-avatar">BS</span><div><strong>Bruno</strong><span>Conta pessoal</span></div><MoreHorizontal size={17} /></div>
                </section>

                <section className="chat-workspace">
                  <div className="chat-header">
                    <div className="chat-person">
                      <div className={'conversation-avatar avatar-' + activeConversation.id}>{activeConversation.initials}</div>
                      <div><h2>{activeConversation.name}</h2><span className="chat-presence">{activeConversation.online ? 'Disponível' : activeConversation.group ? '4 membros' : 'Conversa'}</span></div>
                    </div>
                    <div className="chat-header-actions">
                      <button className={'icon-button ' + (privacyOpen ? 'pressed' : '')} onClick={() => setPrivacyOpen(!privacyOpen)} aria-label="Alternar painel de privacidade"><PanelRight size={18} /></button>
                      <FloatingMenu align="right" className="chat-actions-menu" trigger={<span className="icon-button"><MoreHorizontal size={19} /></span>}>
                        <button className="floating-menu-item" onClick={() => setPinnedIds((current) => current.includes(activeId) ? current.filter((id) => id !== activeId) : [...current, activeId])}><span className="menu-item-icon"><Pin size={16} /></span><span><strong>{pinnedIds.includes(activeId) ? 'Desafixar conversa' : 'Fixar conversa'}</strong><small>Manter no topo da lista</small></span></button>
                        <button className="floating-menu-item" onClick={() => { setConversationSearchOpen(true); setMessageSearch("") }}><span className="menu-item-icon"><Search size={16} /></span><span><strong>Pesquisar nesta conversa</strong><small>Encontrar uma mensagem</small></span></button>
                        <div className="floating-menu-separator" />
                        <button className="floating-menu-item"><span className="menu-item-icon"><Info size={16} /></span><span><strong>Detalhes da conversa</strong></span></button>
                        <button className="floating-menu-item" onClick={() => { const isArchived = archivedIds.includes(activeId); setArchivedIds((current) => isArchived ? current.filter((id) => id !== activeId) : [...current, activeId]); setActiveNav(isArchived ? 'Mensagens' : 'Arquivo') }}><span className="menu-item-icon"><Archive size={16} /></span><span><strong>{archivedIds.includes(activeId) ? 'Restaurar conversa' : 'Arquivar conversa'}</strong></span></button>
                      </FloatingMenu>
                    </div>
                  </div>

                  {conversationSearchOpen && <div className="conversation-message-search"><Search size={16} /><input autoFocus value={messageSearch} onChange={(event) => setMessageSearch(event.target.value)} placeholder="Pesquisar mensagens nesta conversa..." /><button type="button" aria-label="Fechar pesquisa" onClick={() => { setConversationSearchOpen(false); setMessageSearch("") }}><X size={16} /></button></div>}
                  <div className="chat-scroll-area" ref={chatScrollRef} onScroll={(event) => { const element = event.currentTarget; stickToBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 100 }}>
                    <div className="chat-date-divider"><span>Hoje</span></div>
                    <div className="message-list">
                      {visibleMessages.length === 0 ? <div className="chat-empty-state"><MessageCircle size={24} /><strong>{messageSearch ? "Nenhuma mensagem encontrada" : "Esta conversa ainda está vazia"}</strong><span>{messageSearch ? "Experimenta outro termo de pesquisa." : "Envia a primeira mensagem para começar."}</span></div> : <AnimatePresence initial={false}>
                        {visibleMessages.map((message) => (
                          <motion.article key={message.id} className={'message-row ' + (message.own ? 'own-message' : '')} initial={{ opacity: 0, y: 10, scale: .99 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: .22, ease: [.22, 1, .36, 1] }}>
                            <div className={'message-avatar avatar-' + (message.initials === 'EU' ? 'self' : message.initials === 'MC' ? '2' : '3')}>{message.initials}</div>
                            <div className="message-content">
                              <div className="message-meta"><strong>{message.author}</strong><time>{message.time}</time></div>
                              <AnimatePresence initial={false}>{message.replyTo && <motion.div className="message-reply-preview" initial={{ opacity: 0, height: 0, y: 7 }} animate={{ opacity: 1, height: 'auto', y: 0 }} exit={{ opacity: 0, height: 0, y: -5 }} transition={{ duration: .24, ease: [.22, 1, .36, 1] }}><Reply size={13} /><span><strong>{message.replyTo.author}</strong><span>{message.replyTo.text}</span></span></motion.div>}</AnimatePresence>
                              <p>{message.text}</p>
                              <AnimatePresence initial={false}>{message.reactions && message.reactions.length > 0 && <motion.div className="message-reactions" initial={{ opacity: 0, height: 0, y: 5 }} animate={{ opacity: 1, height: 'auto', y: 0 }} exit={{ opacity: 0, height: 0, y: -4 }} transition={{ duration: .2, ease: [.22, 1, .36, 1] }}>{message.reactions.map((reaction, index) => <motion.button type="button" key={reaction.emoji} className={reaction.reactedByMe ? 'reacted-by-me' : ''} aria-label={reaction.reactedByMe ? 'Remover reação ' + reaction.emoji : 'Adicionar reação ' + reaction.emoji} aria-pressed={reaction.reactedByMe} layout initial={{ opacity: 0, scale: .65, y: 5 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: .7 }} transition={{ type: 'spring', stiffness: 520, damping: 27, delay: index * .025 }} whileHover={{ y: -2, scale: 1.06 }} whileTap={{ scale: .92 }} onClick={() => toggleReaction(message.id, reaction.emoji)}>{reaction.emoji}<span>{reaction.count}</span></motion.button>)}</motion.div>}</AnimatePresence>
                            </div>
                            <div className="message-actions">
                              <button type="button" aria-label="Responder à mensagem" title="Responder" onClick={() => { setReplyTo(message); setEmojiPickerOpen(false) }}><Reply size={14} /></button>
                              <button type="button" aria-label="Adicionar reação" title="Adicionar reação" onClick={() => { setReactionPickerFor(reactionPickerFor === message.id ? null : message.id); setEmojiPickerOpen(false) }}><Smile size={14} /></button>
                            </div>
                            {message.own && <CheckCheck className="message-read" size={14} />}
                            <AnimatePresence>{reactionPickerFor === message.id && <motion.div className="message-emoji-picker" initial={{ opacity: 0, scale: .72, y: 12, clipPath: 'circle(0% at 88% 100%)' }} animate={{ opacity: 1, scale: 1, y: 0, clipPath: 'circle(150% at 88% 100%)' }} exit={{ opacity: 0, scale: .92, y: 5, clipPath: 'circle(0% at 88% 100%)' }} transition={{ opacity: { duration: .14 }, scale: { type: 'spring', stiffness: 430, damping: 28 }, y: { type: 'spring', stiffness: 430, damping: 30 }, clipPath: { duration: .34, ease: [.22, 1, .36, 1] } }}>{emojiChoices.map((emoji, index) => <motion.button type="button" key={emoji} initial={{ opacity: 0, scale: .5 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: .035 + index * .012, type: 'spring', stiffness: 520, damping: 24 }} whileHover={{ scale: 1.2, y: -3, rotate: index % 2 ? 7 : -7 }} whileTap={{ scale: .82 }} onClick={() => insertEmoji(emoji)}>{emoji}</motion.button>)}</motion.div>}</AnimatePresence>
                          </motion.article>
                        ))}
                      </AnimatePresence>}
                    </div>
                  </div>

                  <div className="composer-wrap">
                    {activeId === generalChatId && (
                      <div>
                        <span role="status">{window.electronAPI ? chatError || chatStatus : 'Abre a aplicação Electron para te ligares ao servidor.'}</span>
                        {window.electronAPI && chatStatus === 'Desligado' && (
                          <button type="button" onClick={() => {
                            setChatError('')
                            window.electronAPI?.connectChat().catch(() => setChatStatus('Desligado'))
                          }}>Ligar ao servidor</button>
                        )}
                      </div>
                    )}
                    <form className="message-composer" onSubmit={sendMessage}>
                      <AnimatePresence initial={false}>{replyTo && <motion.div className="reply-composer-preview" initial={{ opacity: 0, height: 0, y: 12, scale: .985 }} animate={{ opacity: 1, height: 'auto', y: 0, scale: 1 }} exit={{ opacity: 0, height: 0, y: 7, scale: .99 }} transition={{ type: 'spring', stiffness: 430, damping: 34 }}><div><Reply size={15} /><span>A responder a <strong>{replyTo.author}</strong><small>{replyTo.text}</small></span></div><button type="button" aria-label="Cancelar resposta" onClick={() => setReplyTo(null)}><X size={15} /></button></motion.div>}</AnimatePresence>
                      <textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={handleComposerKeyDown} placeholder={'Enviar mensagem a ' + activeConversation.name + '...'} rows={1} />
                      <div className="composer-toolbar">
                        <div className="composer-tools">
                          <button type="button" aria-label="Anexar ficheiro"><Paperclip size={17} /></button>
                          <button type="button" aria-label="Inserir emoji" onClick={() => { setEmojiPickerOpen((value) => !value); setReactionPickerFor(null) }}><Smile size={17} /></button>
                          <span className="composer-hint">Enter para enviar · Shift + Enter para nova linha</span>
                        </div>
                        <button className="send-button" type="submit" disabled={!draft.trim()} aria-label="Enviar mensagem"><Send size={16} /></button>
                      </div>
                      <AnimatePresence>{emojiPickerOpen && <motion.div className="composer-emoji-picker" initial={{ opacity: 0, scale: .72, y: 14, clipPath: 'circle(0% at 8% 100%)' }} animate={{ opacity: 1, scale: 1, y: 0, clipPath: 'circle(150% at 8% 100%)' }} exit={{ opacity: 0, scale: .93, y: 7, clipPath: 'circle(0% at 8% 100%)' }} transition={{ opacity: { duration: .14 }, scale: { type: 'spring', stiffness: 430, damping: 28 }, y: { type: 'spring', stiffness: 430, damping: 30 }, clipPath: { duration: .34, ease: [.22, 1, .36, 1] } }}>{emojiChoices.map((emoji, index) => <motion.button type="button" key={emoji} initial={{ opacity: 0, scale: .5 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: .035 + index * .012, type: 'spring', stiffness: 520, damping: 24 }} whileHover={{ scale: 1.2, y: -3, rotate: index % 2 ? 7 : -7 }} whileTap={{ scale: .82 }} onClick={() => insertEmoji(emoji)}>{emoji}</motion.button>)}</motion.div>}</AnimatePresence>
                    </form>
                  </div>

                  <AnimatePresence>
                    {activeNav === 'Mensagens' && privacyOpen && (
                      <motion.aside className="privacy-panel floating-privacy-panel" initial={{ opacity: 0, y: 8, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: .98 }} transition={{ duration: .2, ease: [.22, 1, .36, 1] }}>
                        <div className="privacy-inner">
                          <div className="privacy-heading">
                            <div><h2>Privacidade</h2></div>
                            <button className="icon-button" onClick={() => setPrivacyOpen(false)} aria-label="Fechar painel"><X size={16} /></button>
                          </div>
                          <div className="privacy-block">
                            <div className="privacy-stat"><span>Mensagens</span><strong>{activeConversation.messages.length}</strong></div>
                            <div className="privacy-stat"><span>Participantes</span><strong>{activeConversation.group ? '4' : '2'}</strong></div>
                          </div>
                          <div className="privacy-block">
                            <div className="rule-row"><div className="rule-icon"><span className="at-sign">@</span></div><div><strong>Dados pessoais</strong><span>Deteção de padrões</span></div></div>
                            <div className="rule-row"><div className="rule-icon"><FileText size={15} /></div><div><strong>Registo de eventos</strong><span>Histórico de alertas</span></div></div>
                          </div>
                          <button className="privacy-settings-button" onClick={() => setActiveNav('Definições')}><Settings2 size={15} /> Configurar privacidade <ChevronDown size={13} /></button>
                        </div>
                      </motion.aside>
                    )}
                  </AnimatePresence>
                </section>
              </div>
            )}
          </PageTransition>
        </div>
      </main>
    </EntranceAnimation>
  )
}

export default App
