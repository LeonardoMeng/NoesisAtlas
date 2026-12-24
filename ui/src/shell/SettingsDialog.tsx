import type { JSX } from 'react'
import { useEffect, useState } from 'react'
import {
  COMMANDS,
  acceleratorFromEvent,
  availableCommands,
  formatAccelerator,
  type Keymap,
} from '../shared/commands'
import { findConflict } from '../keymap'
import { LOCALES } from '../shared/i18n'
import { useChat, useChatStore } from '../chat/context'
import { useApp } from '../store-context'
import { useT } from '../i18n'

/** Saved on every change, like the other settings. */
function GlobalPromptSetting({ onError }: { onError: (message: string | null) => void }): JSX.Element {
  const prompt = useChat((state) => state.globalPrompt)
  const setPrompt = useChat((state) => state.setGlobalPrompt)
  const t = useT()

  const save = async (text: string): Promise<void> => {
    onError((await setPrompt(text)) ? null : t('settings.errorSave'))
  }

  return (
    <section className="settings__section settings__section--stacked">
      <div>
        <label className="settings__label" htmlFor="global-prompt">
          {t('settings.globalPrompt')}
        </label>
        <div className="settings__sub">{t('settings.globalPromptHint')}</div>
      </div>
      <textarea
        id="global-prompt"
        className="settings__prompt"
        rows={4}
        placeholder={t('settings.globalPromptPlaceholder')}
        disabled={prompt === undefined}
        value={prompt ?? ''}
        onChange={(event) => void save(event.target.value)}
      />
    </section>
  )
}

export function SettingsDialog(): JSX.Element | null {
  const readOnly = useApp((state) => state.documents.readOnly)
  const open = useApp((state) => state.settingsOpen)
  const keymap = useApp((state) => state.keymap)
  const setKeymap = useApp((state) => state.setKeymap)
  const resetKeymap = useApp((state) => state.resetKeymap)
  const locale = useApp((state) => state.locale)
  const setLocale = useApp((state) => state.setLocale)
  const close = useApp((state) => state.setSettingsOpen)
  const hasTutor = useChatStore() !== null
  const t = useT()

  const [recording, setRecording] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      setRecording(null)
      setError(null)
    }
  }, [open])

  useEffect(() => {
    if (!recording) return
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape') {
        setRecording(null)
        return
      }
      const accelerator = acceleratorFromEvent(event)
      if (!accelerator) return
      // Require at least one modifier so plain typing can't become a shortcut.
      if (!/Cmd|Ctrl|Alt/.test(accelerator)) {
        setError(t('settings.errorModifier'))
        return
      }
      const clash = findConflict(keymap, recording, accelerator)
      if (clash) {
        const otherDef = COMMANDS.find((command) => command.id === clash)
        const other = otherDef ? t(otherDef.labelKey) : clash
        setError(t('settings.errorConflict', { name: other }))
        return
      }
      setError(null)
      setKeymap({ ...keymap, [recording]: accelerator })
      setRecording(null)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [recording, keymap, setKeymap])

  if (!open) return null

  return (
    <div className="palette" role="dialog" aria-modal onClick={() => close(false)}>
      <div className="settings" onClick={(event) => event.stopPropagation()}>
        <header className="settings__head">
          <div className="settings__title">{t('settings.title')}</div>
        </header>

        <section className="settings__section">
          <div>
            <div className="settings__label">{t('settings.language')}</div>
            <div className="settings__sub">{t('settings.languageHint')}</div>
          </div>
          <div className="segmented">
            {LOCALES.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                className={`segmented__item${locale === id ? ' is-active' : ''}`}
                aria-pressed={locale === id}
                onClick={() => setLocale(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        {hasTutor && <GlobalPromptSetting onError={setError} />}

        <section className="settings__section settings__section--keys">
          <div>
            <div className="settings__label">{t('settings.shortcuts')}</div>
            <div className="settings__sub">{t('settings.shortcutsHint')}</div>
          </div>
          <button className="settings__link" type="button" onClick={() => resetKeymap()}>
            {t('settings.reset')}
          </button>
        </section>

        <div className="settings__list">
          {availableCommands(readOnly).map((command) => (
            <div key={command.id} className="settings__row">
              <span className="settings__label">{t(command.labelKey)}</span>
              <button
                type="button"
                className={`settings__key${recording === command.id ? ' is-recording' : ''}`}
                onClick={() => {
                  setError(null)
                  setRecording(command.id)
                }}
              >
                {recording === command.id
                  ? t('settings.recording')
                  : formatAccelerator(keymap[command.id] ?? '')}
              </button>
            </div>
          ))}
        </div>

        <footer className="settings__foot">
          <span className="settings__error">{error ?? ''}</span>
          <button className="settings__done" type="button" onClick={() => close(false)}>
            {t('settings.done')}
          </button>
        </footer>
      </div>
    </div>
  )
}

export type { Keymap }
