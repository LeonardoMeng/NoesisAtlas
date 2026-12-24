import type { SessionEvent, ToolCall } from '@noesis/core'
import type { JSX } from 'react'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { useT } from '../i18n'
import { findPage } from '../notes'
import { useApp } from '../store-context'
import { useChat } from './context'
import { createMessageRenderer, inCodeBlock } from './markdown'
import { NoteDiff } from './NoteDiff'

const COPIED_MS = 1500

const Markdown = memo(function Markdown({
  text,
  render,
}: {
  text: string
  render: (text: string) => string
}): JSX.Element {
  // Escaped and link-filtered by the renderer.
  return <div className="chatmd" dangerouslySetInnerHTML={{ __html: render(text) }} />
})

function CopyButton({ text }: { text: string }): JSX.Element {
  const t = useT()
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <button
      className="chatview__copy"
      type="button"
      onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}
    >
      {t(copied ? 'chat.copied' : 'chat.copy')}
    </button>
  )
}

function Message({
  from,
  text,
  render,
}: {
  from: 'user' | 'assistant'
  text: string
  render: (text: string) => string
}): JSX.Element {
  // What the learner types is shown as typed, unless it has a code block.
  const markdown = from === 'assistant' || /^ {0,3}(```|~~~)/m.test(text)
  return (
    <div className={`chatview__turn chatview__turn--${from}`}>
      <div className={`chatview__msg chatview__msg--${from}`}>
        {markdown ? <Markdown text={text} render={render} /> : text}
      </div>
      <CopyButton text={text} />
    </div>
  )
}

type ToolResult = Extract<SessionEvent, { type: 'tool_result' }>

function ToolRow({ call, result }: { call: ToolCall | undefined; result: ToolResult }): JSX.Element {
  const t = useT()
  const points = useChat((state) => state.points)
  const pages = useApp((state) => state.pages)
  const args = (call?.arguments ?? {}) as Record<string, unknown>

  if (result.toolName === 'propose_note_edit') {
    const path = String(args.path)
    const title = findPage(pages, path)?.title ?? path
    return (
      <details className="chatview__tool">
        <summary>{t(result.isError ? 'chat.editNotWritten' : 'chat.editWritten', { title })}</summary>
        {result.isError && <p>{result.content}</p>}
        <NoteDiff oldText={String(args.old_text ?? '')} newText={String(args.new_text ?? '')} />
      </details>
    )
  }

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

function EditCard(): JSX.Element | null {
  const t = useT()
  const openPage = useApp((state) => state.openPage)
  const edit = useChat((state) => state.edit)
  const decideEdit = useChat((state) => state.decideEdit)
  if (!edit) return null
  return (
    <section className="editcard">
      <header>
        {t('chat.editProposed')}{' '}
        <button className="editcard__note" type="button" onClick={() => void openPage(edit.relPath)}>
          {edit.title}
        </button>
        {!edit.oldText && ` · ${t('chat.editAtEnd')}`}
      </header>
      <NoteDiff oldText={edit.oldText} newText={edit.newText} />
      <footer>
        <button className="doc-empty__btn" type="button" onClick={() => decideEdit(false)}>
          {t('chat.editDecline')}
        </button>
        <button className="doc-empty__btn editcard__accept" type="button" onClick={() => decideEdit(true)}>
          {t('chat.editAccept')}
        </button>
      </footer>
    </section>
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
  const waiting = useChat((state) => state.edit !== null)
  const interrupted = useChat((state) => state.interrupted)
  const error = useChat((state) => state.error)
  const send = useChat((state) => state.send)
  const stop = useChat((state) => state.stop)

  const [draft, setDraft] = useState('')
  const logRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  /** Follow new text only while the reader is at the end. */
  const following = useRef(true)

  const render = useMemo(() => createMessageRenderer((path) => findPage(pages, path) !== null, t('chat.copy')), [pages, t])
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
  }, [events, partial, interrupted, waiting])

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
          const target = event.target as HTMLElement
          const copy = target.closest<HTMLElement>('button[data-copy]')
          if (copy) {
            const code = copy.closest('.chatmd__code')?.querySelector('code')?.textContent ?? ''
            void navigator.clipboard.writeText(code).then(() => {
              copy.textContent = t('chat.copied')
              setTimeout(() => (copy.textContent = t('chat.copy')), COPIED_MS)
            })
            return
          }
          const link = target.closest<HTMLElement>('a[data-note]')
          if (!link?.dataset.note) return
          event.preventDefault()
          void openPage(link.dataset.note)
        }}
      >
        <div className="chatview__log">
          {!started && <h1 className="chatview__start">{t('chat.startTitle')}</h1>}
          {events.map((event) => {
            if (event.type === 'user_message') {
              return <Message key={event.id} from="user" text={event.content} render={render} />
            }
            if (event.type === 'tool_result') {
              return <ToolRow key={event.id} call={calls.get(event.toolCallId)} result={event} />
            }
            return event.content && <Message key={event.id} from="assistant" text={event.content} render={render} />
          })}
          {partial && <Message from="assistant" text={partial} render={render} />}
          {busy && <EditCard />}
          {busy && !partial && !waiting && <div className="chatview__notice">{t('chat.thinking')}</div>}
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
              // Inside an open ``` block, Enter starts the next line of code.
              const { value, selectionStart } = event.currentTarget
              if (inCodeBlock(value.slice(0, selectionStart))) return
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
