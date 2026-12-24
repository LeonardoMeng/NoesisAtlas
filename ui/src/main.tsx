import { mountApp } from '.'
import { fixtureLearning } from './dev/fixture-learning'
import { fixtureNotes } from './dev/fixture-notes'
import { createMemoryClient } from './dev/memory-client'
import { createScriptedChat } from './dev/scripted-chat'

const REPLY = `This is a canned reply; no model is connected.

Softmax turns scores into weights: $w_i = e^{s_i} / \\sum_j e^{s_j}$. Your note on
[注意力机制](<Machine Learning/注意力机制.md>) uses it.`

mountApp({
  documents: createMemoryClient('Test notes', fixtureNotes),
  chat: createScriptedChat(REPLY, undefined, fixtureLearning),
})
