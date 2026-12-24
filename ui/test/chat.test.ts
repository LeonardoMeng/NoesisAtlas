import { expect, it, vi } from 'vitest'
import { createMessageRenderer, inCodeBlock } from '../src/chat/markdown'
import { createChatStore } from '../src/chat/store'
import { createScriptedChat } from '../src/dev/scripted-chat'

const render = createMessageRenderer((path) => path === 'Rust/Move semantics.md', 'Copy')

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

it('highlights code blocks and escapes what is in them', () => {
  const html = render('```python\ndef f(x):\n    return "<b>"\n```')
  expect(html).toContain('<span>python</span><button type="button" data-copy>Copy</button>')
  expect(html).toContain('<span class="hljs-keyword">def</span>')
  expect(html).toContain('&lt;b&gt;')
  expect(render('```py\nimport os\n```')).toContain('hljs-keyword')
  expect(render('```"><img>\n<img>\n```')).not.toContain('<img')
  // A reply that is still streaming has no closing fence yet.
  expect(render('```python\nimport os')).toContain('hljs-keyword')
})

it('knows when the text ends inside a code block', () => {
  expect(inCodeBlock('```python')).toBe(true)
  expect(inCodeBlock('Look:\n```python\nx = 1')).toBe(true)
  expect(inCodeBlock('```python\nx = 1\n```')).toBe(false)
  expect(inCodeBlock('````md\n```\n````')).toBe(false)
  expect(inCodeBlock('```x``` inline')).toBe(false)
  expect(inCodeBlock('plain')).toBe(false)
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

it('keeps the global prompt across chats and says when it could not be saved', async () => {
  const client = createScriptedChat('Hi', 0)
  await client.globalPrompt.save('Correct my English')
  const store = createChatStore(client)
  expect(store.getState().globalPrompt).toBeUndefined()
  await store.getState().reload()
  expect(store.getState().globalPrompt).toBe('Correct my English')

  expect(await store.getState().setGlobalPrompt('Be brief')).toBe(true)
  store.getState().newChat()
  expect(store.getState().globalPrompt).toBe('Be brief')
  expect(await client.globalPrompt.load()).toBe('Be brief')

  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  client.globalPrompt.save = () => Promise.reject(new Error('disk full'))
  expect(await store.getState().setGlobalPrompt('Be briefer')).toBe(false)
  logged.mockRestore()
})
