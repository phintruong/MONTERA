import { Fragment, useEffect, useState } from 'react'
import { exportLog, productId, study, switchProduct, useStore } from '../store'
import { generated, productIds, productNames, type CatalogEntry } from '../data/products'

// Every product the picker can switch to: full guides, then simplified, then parts-only, by category.
interface PickerEntry {
  id: string
  name: string
  group: string
  key: string // lower-case, accents stripped: "poang" finds POÄNG
  partsOnly: boolean
}
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const GROUP_NOTE: Record<CatalogEntry['from'], string> = {
  flatpack: 'simplified',
  'ikea-manual': 'parts only',
}
const ENTRIES: PickerEntry[] = [
  ...productIds.map((id) => ({ id, name: productNames[id], group: 'Full guides', partsOnly: false })),
  ...(['flatpack', 'ikea-manual'] as const).flatMap((from) =>
    generated
      .filter((c) => c.from === from)
      .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name))
      .map((c) => ({ id: c.id, name: c.name, group: `${c.category} · ${GROUP_NOTE[from]}`, partsOnly: from === 'ikea-manual' })),
  ),
].map((e) => ({ ...e, key: fold(`${e.name} ${e.group} ${e.id}`) }))
const PARTS_ONLY = ENTRIES.filter((e) => e.partsOnly).length
const SUGGEST = ['LACK', 'KALLAX', 'BILLY']

/** The product name doubles as the product switch: type to search. Switching reloads with ?product=. */
export function ProductPicker({ compact = false }: { compact?: boolean }) {
  const step = useStore((s) => s.step)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [hi, setHi] = useState(0)
  // Switching reloads and drops progress, so mid-build the first pick only asks.
  const [confirmId, setConfirmId] = useState<string | null>(null)
  // Parts-only guides are thinner, so browsing hides them until asked; typing searches everything.
  const [showAll, setShowAll] = useState(productId.startsWith('im-'))
  const words = fold(query).split(/\s+/).filter(Boolean)
  const results = ENTRIES.filter((e) => (words.length > 0 || showAll || !e.partsOnly) && words.every((w) => e.key.includes(w)))
  const hidden = words.length === 0 && !showAll
  const current = ENTRIES.find((e) => e.id === productId)

  const search = (q: string) => {
    setQuery(q)
    setHi(0)
    setConfirmId(null)
  }
  const choose = (id: string) => {
    if (id === productId) return setOpen(false)
    if (step > 0 && confirmId !== id) return setConfirmId(id)
    setOpen(false)
    useStore.getState().record('product_switch', { to: id, query, fromStep: step })
    switchProduct(id)
  }

  return (
    <div className={`relative w-full ${compact ? '' : 'side:w-[min(22rem,40vw)] short:side:w-[min(16rem,30vw)]'}`}>
      <label className="relative flex items-center">
        <span className="sr-only">Search products</span>
        <svg className="pointer-events-none absolute left-4 h-4 w-4 text-ink" viewBox="0 0 16 16" aria-hidden>
          <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        <input
          role="combobox"
          aria-expanded={open}
          aria-controls="product-results"
          aria-activedescendant={open && results[hi] ? `product-${results[hi].id}` : undefined}
          value={open ? query : (current?.name ?? '')}
          placeholder="Search, e.g. kallax"
          // Phone keyboards: a "search" key, and no autocorrect turning "kallax" into "Kallas".
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          onFocus={(e) => {
            setOpen(true)
            search('')
            e.currentTarget.select()
          }}
          onBlur={() => setOpen(false)}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setHi((h) => Math.min(h + 1, results.length - 1))
              setConfirmId(null)
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setHi((h) => Math.max(h - 1, 0))
              setConfirmId(null)
            } else if (e.key === 'Enter' && results[hi]) {
              choose(results[hi].id)
            } else if (e.key === 'Escape') {
              e.currentTarget.blur()
            }
          }}
          className={`${compact ? 'h-11' : 'h-14'} w-full truncate rounded-full border bg-canvas pr-4 pl-11 text-base text-ink transition-colors duration-150 placeholder:text-ink-soft hover:border-ink ${
            open ? 'border-ink font-normal' : 'border-hairline font-bold'
          }`}
        />
      </label>
      {open && (
        <ul
          id="product-results"
          role="listbox"
          aria-label="Products"
          // Phones: full width under the header, short enough to stay above the on-screen keyboard.
          className="absolute z-20 mt-2 max-h-[45dvh] w-[calc(100vw-1.5rem-env(safe-area-inset-left)-env(safe-area-inset-right))] overflow-y-auto overscroll-contain rounded-lg border border-ink bg-canvas side:max-h-[60dvh] side:w-full"
          // Keep focus in the input so clicking a result doesn't close the list first.
          onMouseDown={(e) => e.preventDefault()}
        >
          {results.length === 0 && (
            <li className="flex flex-col gap-3 px-4 py-4" role="presentation">
              <span className="text-base">No guide for “{query}” yet. Try:</span>
              <span className="flex flex-wrap gap-2">
                {SUGGEST.map((s) => (
                  <button
                    key={s}
                    className="h-11 rounded-full border border-hairline px-4 text-base font-bold transition-colors duration-150 hover:bg-hover"
                    onClick={() => search(s.toLowerCase())}
                  >
                    {s}
                  </button>
                ))}
              </span>
            </li>
          )}
          {results.map((e, i) => {
            const asking = confirmId === e.id
            return (
              <Fragment key={e.id}>
                {e.group !== results[i - 1]?.group && (
                  <li
                    role="presentation"
                    className="sticky top-0 border-b border-hairline bg-canvas px-4 pt-3 pb-1.5 text-sm font-bold text-ink-soft"
                  >
                    {e.group}
                  </li>
                )}
                <li
                  id={`product-${e.id}`}
                  role="option"
                  aria-selected={i === hi}
                  onMouseEnter={() => setHi(i)}
                  onClick={() => choose(e.id)}
                  className={`flex min-h-12 cursor-pointer flex-col justify-center px-4 py-2 ${
                    asking ? 'bg-yellow' : i === hi ? 'bg-hover' : ''
                  }`}
                >
                  <span className={`text-base ${e.id === productId || asking ? 'font-bold' : ''}`}>
                    {e.name}
                    {e.id === productId && <span className="font-normal text-ink-soft"> · open now</span>}
                  </span>
                  {asking && (
                    <span className="text-base">Leave step {step + 1} of {current?.name}? Choose it again to switch.</span>
                  )}
                </li>
              </Fragment>
            )
          })}
          {hidden && (
            <li role="presentation" className="border-t border-hairline">
              <button
                className="flex min-h-14 w-full flex-col justify-center px-4 py-2 text-left transition-colors duration-150 hover:bg-hover"
                onClick={() => setShowAll(true)}
              >
                <span className="text-base font-bold">Show {PARTS_ONLY} more</span>
                <span className="text-sm text-ink-soft">Parts only: you follow the paper manual for fittings</span>
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  )
}

export function StudyBar({ className = 'right-3 bottom-3 side:right-6 side:bottom-6' }: { className?: string }) {
  const participant = useStore((s) => s.participant)
  const setParticipant = useStore((s) => s.setParticipant)
  const [start] = useState(() => Date.now())
  const [now, setNow] = useState(start)
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])
  const sec = Math.floor((now - start) / 1000)
  return (
    <div className={`absolute flex items-center gap-2 rounded-full bg-ink py-1.5 pr-1.5 pl-4 text-sm text-white ${className}`}>
      <input
        value={participant}
        onChange={(e) => setParticipant(e.target.value)}
        placeholder="Participant"
        className="h-9 w-28 bg-transparent placeholder:text-white/60"
        aria-label="Participant ID"
      />
      <span className="tabular-nums">
        {Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}
      </span>
      <span className="text-white/60">{study.cond}</span>
      <button className="h-9 rounded-full bg-canvas px-4 font-bold text-ink" onClick={exportLog}>
        Export
      </button>
    </div>
  )
}
