import React, { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { RichEditor } from '../src/components/ui/rich-editor'
import { I18nProvider } from '../src/contexts/i18n-context'

type PickMode = 'none' | 'relative' | 'https' | 'protocol-relative' | 'backslash' | 'javascript' | 'throw' | 'deferred'

function Fixture() {
  const [value, setValue] = useState('<p>Initial article</p>')
  const [readOnly, setReadOnly] = useState(false)
  const [changes, setChanges] = useState(0)
  const [pickMode, setPickMode] = useState<PickMode>('none')
  const pendingResolve = useRef<((url: string | null) => void) | null>(null)

  const onPickImage = pickMode === 'none'
    ? undefined
    : () => {
        if (pickMode === 'relative') return '/uploads/2026/demo.png'
        if (pickMode === 'https') return 'https://cdn.example.test/pic.png'
        if (pickMode === 'protocol-relative') return '//evil.example.test/x.png'
        if (pickMode === 'backslash') return '/\\evil.example.test/x.png'
        if (pickMode === 'javascript') return 'javascript:alert(1)'
        if (pickMode === 'throw') throw new Error('sync picker failure')
        return new Promise<string | null>(resolve => { pendingResolve.current = resolve })
      }

  return <I18nProvider options={{ defaultLocale: 'en-US' }}>
    <label htmlFor="article-body">Article body</label>
    <p id="article-help">Synthetic editor fixture</p>
    <RichEditor id="article-body" aria-label="Article body" aria-describedby="article-help" value={value} readOnly={readOnly}
      onPickImage={onPickImage}
      onChange={html => { setValue(html); setChanges(count => count + 1) }} />
    <button onClick={() => setValue('<p>Server replacement</p>')}>Replace value</button>
    <button onClick={() => setReadOnly(value => !value)}>Toggle readonly</button>
    <button data-testid="mode-none" onClick={() => setPickMode('none')}>Mode none</button>
    <button data-testid="mode-relative" onClick={() => setPickMode('relative')}>Mode relative</button>
    <button data-testid="mode-https" onClick={() => setPickMode('https')}>Mode https</button>
    <button data-testid="mode-proto" onClick={() => setPickMode('protocol-relative')}>Mode proto</button>
    <button data-testid="mode-backslash" onClick={() => setPickMode('backslash')}>Mode backslash</button>
    <button data-testid="mode-js" onClick={() => setPickMode('javascript')}>Mode js</button>
    <button data-testid="mode-throw" onClick={() => setPickMode('throw')}>Mode throw</button>
    <button data-testid="mode-deferred" onClick={() => setPickMode('deferred')}>Mode deferred</button>
    <button data-testid="resolve-deferred" onClick={() => { pendingResolve.current?.('/uploads/late.png'); pendingResolve.current = null }}>Resolve deferred</button>
    <output data-testid="change-count">{changes}</output>
    <output data-testid="stored-html">{value}</output>
  </I18nProvider>
}

localStorage.clear()
createRoot(document.getElementById('root')!).render(<Fixture />)
