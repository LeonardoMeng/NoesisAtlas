import type { JSX } from 'react'
import { useT } from '../i18n'
import { ChatIcon, ChatPlusIcon } from '../shell/Icons'
import { useChat } from './context'

/** The sidebar while Chat is open: earlier chats. */
export function ChatPanel(): JSX.Element {
  const t = useT()
  const chats = useChat((state) => state.chats)
  const chatId = useChat((state) => state.chatId)
  const newChat = useChat((state) => state.newChat)
  const openChat = useChat((state) => state.openChat)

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
    </div>
  )
}
