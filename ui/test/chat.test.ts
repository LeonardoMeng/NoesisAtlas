import { expect, it } from 'vitest'
import { createReplyRenderer } from '../src/chat/markdown'
import { createChatStore } from '../src/chat/store'
import { createScriptedChat } from '../src/dev/scripted-chat'

const render = createReplyRenderer((path) => path === 'Rust/Move semantics.md')

it('links notes that exist and nothing unsafe', () => {
  const link = '<a href="#" data-note="Rust/Move semantics.md">Moves</a>'
  expect(render('[Moves](<Rust/Move semantics.md>)')).toContain(link)
  expect(render('[Moves](Rust/Move%20semantics.md)')).toContain(link)
  expect(render('[Gone](Gone.md)')).toBe('<p>Gone</p>\n')
  expect(render('[x](javascript:alert(1))')).not.toContain('<a')
  expect(render('<img src=x onerror=alert(1)>')).not.toContain('<img')
  expect(render('![a](https://example.com/a.png)')).not.toContain('<img')
  expect(render('[site](https://example.com)')).toContain('href="https://example.com"')
})

it('renders formulas', () => {
  expect(render('$x^2$')).toContain('class="katex"')
})

it('streams a reply, then shows the stored message once', async () => {
  const store = createChatStore(createScriptedChat('Hello there', 0))
  await store.getState().reload()
  const streamed: string[] = []
  store.subscribe((state) => streamed.push(state.streaming))
  await store.getState().send('Hi')
  expect(streamed).toContain('Hell')
  expect(store.getState()).toMatchObject({ streaming: '', busyId: null, interrupted: null })
  expect(store.getState().events.map((event) => event.type)).toEqual(['user_message', 'assistant_message'])
  expect(store.getState().chats).toMatchObject([{ title: 'Hi' }])
})

it('keeps a running reply with its own chat', async () => {
  const store = createChatStore(createScriptedChat('Hello there', 1))
  const first = store.getState().chatId
  const turn = store.getState().send('Hi')
  store.getState().newChat()
  await store.getState().send('ignored while busy')
  await turn
  expect(store.getState().events).toEqual([])
  await store.getState().openChat(first)
  expect(store.getState().events).toHaveLength(2)
})

it('shows what was said when the turn is stopped', async () => {
  const store = createChatStore(createScriptedChat('Hello there', 5))
  const turn = store.getState().send('Hi')
  store.subscribe((state) => {
    if (state.streaming) store.getState().stop()
  })
  await turn
  expect(store.getState().interrupted).toEqual({ status: 'stopped' })
  expect(store.getState().streaming).not.toBe('')
})
