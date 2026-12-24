import { mountApp } from '.'
import { fixtureNotes } from './dev/fixture-notes'
import { createMemoryClient } from './dev/memory-client'

mountApp(createMemoryClient('Test notes', fixtureNotes))
