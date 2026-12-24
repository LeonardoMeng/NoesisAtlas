import type { SessionEvent, ToolCall } from '@noesis/core'
import type { JSX } from 'react'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { useT } from '../i18n'
import { findPage } from '../notes'
import { useApp } from '../store-context'
import { useChat } from './context'
import { createReplyRenderer } from './markdown'

const Reply = memo(function Reply({
  text,
  render,
}: {
  text: string
  render: (text: string) => string
}): JSX.Element {
  return (
    <div
      className="chatview__msg chatview__msg--assistant chatmd"
      // Escaped and link-filtered by the renderer.
      dangerouslySetInnerHTML={{ __html: render(text) }}
    />
  )
})

type ToolResult = Extract<SessionEvent, { type: 'tool_result' }>

function ToolRow({ call, result }: { call: ToolCall | undefined; result: ToolResult }): JSX.Element {
  const t = useT()
  const points = useChat((state) => state.points)
  const args = (call?.arguments ?? {}) as Record<string, unknown>

  let label = t('chat.tool', { name: result.toolName })
  if (result.toolName === 'record_evidence' && !result.isError) {
    const point = points.find(({ id }) => id === args.pointId)?.title ?? String(args.pointId)
    label = t('chat.evidence', { point, layer: String(args.layer), outcome: String(args.outcome) })
  }
  return (
    <details className={`chatview__tool${result.isError ? ' is-failed' : ''}`}>
      <summary>{label}</summary>
      <pre>
        {JSON.stringify(args, null, 2)}
        {'\n\n'}
        {result.content}
      </pre>
    </details>
  )
}

export function ChatView(): JSX.Element {
  const t = useT()
  const root = useApp((state) => state.root)
  const pages = useApp((state) => state.pages)
  const openPage = useApp((state) => state.openPage)
  const chooseWorkspace = useApp((state) => state.chooseWorkspace)
  const model = useChat((state) => state.model)
  const chatId = useChat((state) => state.chatId)
  const events = useChat((state) => state.events)
  const busyId = useChat((state) => state.busyId)
  const streaming = useChat((state) => state.streaming)
  const interrupted = useChat((state) => state.interrupted)
  const error = useChat((state) => state.error)
  const send = useChat((state) => state.send)
  const stop = useChat((state) => state.stop)

  const [draft, setDraft] = useState('')
  const logRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  /** Follow new text only while the reader is at the end. */
  const following = useRef(true)

  const render = useMemo(() => createReplyRenderer((path) => findPage(pages, path) !== null), [pages])
  const calls = useMemo(
    () =>
      new Map(
        events.flatMap((event) =>
          event.type === 'assistant_message' ? (event.toolCalls ?? []).map((call) => [call.id, call] as const) : [],
        ),
      ),
    [events],
  )

  const busy = busyId === chatId
  const partial = busy || interrupted ? streaming : ''
  const started = events.length > 0 || busy || interrupted !== null || error !== null
  const ready = root !== null && Boolean(model)

  useEffect(() => {
    following.current = true
    inputRef.current?.focus()
  }, [chatId, ready])

  useEffect(() => {
    if (following.current) logRef.current?.scrollTo({ top: logRef.current.scrollHeight })
  }, [events, partial, interrupted])

  const submit = (): void => {
    if (!ready || busyId || !draft.trim()) return
    following.current = true
    setDraft('')
    void send(draft)
  }

  return (
    <main className="main chatview">
      <div
        className="chatview__scroll"
        ref={logRef}
        onScroll={({ currentTarget: log }) => {
          following.current = log.scrollHeight - log.scrollTop - log.clientHeight < 40
        }}
        onClick={(event) => {
          const link = (event.target as HTMLElement).closest<HTMLElement>('a[data-note]')
          if (!link?.dataset.note) return
          event.preventDefault()
          void openPage(link.dataset.note)
        }}
      >
        <div className="chatview__log">
          {!started && <h1 className="chatview__start">{t('chat.startTitle')}</h1>}
          {events.map((event) => {
            if (event.type === 'user_message') {
              return (
                <div key={event.id} className="chatview__msg chatview__msg--user">
                  {event.content}
                </div>
              )
            }
            if (event.type === 'tool_result') {
              return <ToolRow key={event.id} call={calls.get(event.toolCallId)} result={event} />
            }
            return event.content && <Reply key={event.id} text={event.content} render={render} />
          })}
          {partial && <Reply text={partial} render={render} />}
          {busy && !partial && <div className="chatview__notice">{t('chat.thinking')}</div>}
          {interrupted?.status === 'stopped' && <div className="chatview__notice">{t('chat.stopped')}</div>}
          {interrupted?.status === 'failed' && (
            <div className="chatview__notice is-error">{t('chat.failed', { message: interrupted.message })}</div>
          )}
          {error && <div className="chatview__notice is-error">{error}</div>}
        </div>
      </div>

      <div className="chatview__composer">
        {root === null && (
          <div className="chatview__notice">
            {t('chat.noWorkspace')}{' '}
            <button className="doc-empty__btn" type="button" onClick={() => void chooseWorkspace()}>
              {t('page.empty.open')}
            </button>
          </div>
        )}
        {model === null && <div className="chatview__notice">{t('chat.noModel')}</div>}
        <div className="chatview__box">
          <textarea
            ref={inputRef}
            rows={3}
            value={draft}
            disabled={!ready}
            placeholder={t('chat.placeholder')}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              // Enter also confirms a word in a Chinese input method.
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
              event.preventDefault()
              submit()
            }}
          />
          <div className="chatview__bar">
            <span className="chatview__notice">{model}</span>
            {busy ? (
              <button className="doc-empty__btn" type="button" onClick={stop}>
                {t('chat.stop')}
              </button>
            ) : (
              <button
                className="doc-empty__btn"
                type="button"
                disabled={!ready || busyId !== null || !draft.trim()}
                onClick={submit}
              >
                {t('chat.send')}
              </button>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}
