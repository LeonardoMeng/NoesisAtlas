import type { JSX } from 'react'
import { useState } from 'react'
import { useT } from '../i18n'
import { ChatIcon, ChatPlusIcon, PlusIcon } from '../shell/Icons'
import { useChat } from './context'

/** The sidebar while Chat is open: earlier chats, and what evidence can be about. */
export function ChatPanel(): JSX.Element {
  const t = useT()
  const chats = useChat((state) => state.chats)
  const points = useChat((state) => state.points)
  const chatId = useChat((state) => state.chatId)
  const newChat = useChat((state) => state.newChat)
  const openChat = useChat((state) => state.openChat)
  const addPoint = useChat((state) => state.addPoint)
  const [adding, setAdding] = useState(false)

  return (
    <div className="chatpanel">
      <button className="chatpanel__row" type="button" onClick={newChat}>
        <ChatPlusIcon size={16} />
        <span>{t('chat.newChat')}</span>
      </button>

      <div className="sidebar__section">{t('chat.recent')}</div>
      {chats.length === 0 && <div className="chatpanel__empty">{t('chat.noChats')}</div>}
      {chats.map((chat) => (
        <button
          key={chat.id}
          className={`chatpanel__row${chat.id === chatId ? ' is-active' : ''}`}
          type="button"
          title={chat.title}
          onClick={() => void openChat(chat.id)}
        >
          <ChatIcon size={15} />
          <span className="chatpanel__title">{chat.title}</span>
        </button>
      ))}

      <div className="sidebar__section">
        <span className="sidebar__section-name">{t('chat.points')}</span>
        <span className="sidebar__section-actions">
          <button
            type="button"
            className="iconbtn iconbtn--sm"
            title={t('chat.addPoint')}
            aria-label={t('chat.addPoint')}
            onClick={() => setAdding(true)}
          >
            <PlusIcon size={14} />
          </button>
        </span>
      </div>
      {adding && (
        <input
          className="chatpanel__input"
          autoFocus
          placeholder={t('chat.pointTitle')}
          onBlur={() => setAdding(false)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Escape') setAdding(false)
            if (event.key !== 'Enter') return
            const title = event.currentTarget.value.trim()
            setAdding(false)
            if (title) void addPoint(title)
          }}
        />
      )}
      {points.length === 0 && !adding && <div className="chatpanel__empty">{t('chat.noPoints')}</div>}
      {points.map((point) => (
        <div key={point.id} className="chatpanel__point" title={point.title}>
          {point.title}
        </div>
      ))}
    </div>
  )
}
