import { useEffect, useRef, useState } from 'react'
import { assembly, useStore } from '../store'
import { TrueSize } from './TrueSize'
import { pill } from './styles'
import type { Answer } from '../ask/ask'
import { IconBack, IconCheck, IconPause, IconPlay, IconReplay, IconWarning } from './icons'

const circle =
  'inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-hairline text-ink transition-colors duration-150 hover:bg-hover disabled:text-hairline disabled:hover:bg-transparent'
const heading = 'text-base font-bold text-ink'

// "~4 s", "~1½ min"
function shortTime(sec: number) {
  if (sec < 60) return `~${Math.round(sec)} s`
  const halves = Math.round(sec / 30)
  return `~${Math.floor(halves / 2)}${halves % 2 ? '½' : ''} min`
}

export function StepHeader({ compact }: { compact: boolean }) {
  const step = useStore((s) => s.step)
  const s = assembly.steps[step]
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-end gap-4">
        <span className="text-[64px] leading-[0.8] font-bold tracking-[-0.05em] tabular-nums roomy:text-[104px]" aria-hidden>
          {step + 1}
        </span>
        <div className="min-w-0 pb-0.5">
          <p className="text-base text-ink-soft">
            Step {step + 1} of {assembly.steps.length}
            {s.typical && <> · most people {shortTime(s.typical.medianSec)}</>}
          </p>
          <h1 className="text-xl leading-tight font-bold tracking-[-0.01em] roomy:text-2xl">{s.title}</h1>
        </div>
      </div>
      <p className={`max-w-[60ch] text-lg leading-relaxed ${compact ? 'line-clamp-2' : ''}`}>{s.instruction}</p>
      {s.warning && (
        <div className="flex items-start gap-3 rounded-lg bg-yellow px-4 py-3" role="alert">
          <span className="mt-0.5 shrink-0">
            <IconWarning />
          </span>
          <p className="text-base leading-snug font-bold">{s.warning}</p>
        </div>
      )}
    </div>
  )
}

export function Controls() {
  const step = useStore((s) => s.step)
  const t = useStore((s) => s.t)
  const playing = useStore((s) => s.playing)
  const checked = useStore((s) => s.checked[s.step])
  const nudged = useStore((s) => s.nudged)
  const finished = useStore((s) => s.finished)
  const { back, replay, togglePlay, setT, next } = useStore.getState()
  const items = assembly.steps[step].checklist
  const allTicked = items.every((_, i) => checked?.[i])
  const last = step === assembly.steps.length - 1
  // A watch-out step holds Next once: its unticked checks turn red where they are (see Checklist).
  const nudge = nudged === step && !allTicked
  // One button for the animation: pause while it plays, replay once it has finished.
  const ended = t >= 1
  const playLabel = ended ? 'Replay step' : playing ? 'Pause' : 'Play'

  return (
    <div className="flex flex-col gap-3">
      <input
        type="range"
        min={0}
        max={1000}
        value={Math.round(t * 1000)}
        onChange={(e) => setT(Number(e.target.value) / 1000, 'scrub')}
        // Tall touch target; hidden on short landscape screens, where Replay covers it.
        className="h-8 w-full short:hidden"
        aria-label="Scrub animation"
      />
      <div className="flex items-center gap-2">
        <button className={circle} onClick={() => back('button')} disabled={step === 0} aria-label="Previous step" title="Previous step (←)">
          <IconBack />
        </button>
        <button className={circle} onClick={() => (ended ? replay('button') : togglePlay())} aria-label={playLabel} title={`${playLabel} (${ended ? 'R' : 'space'})`}>
          {ended ? <IconReplay /> : playing ? <IconPause /> : <IconPlay />}
        </button>
        <button
          className={`${pill} flex-1 select-none ${
            finished ? 'bg-ink text-white' : nudge ? 'border border-ink text-ink hover:bg-hover' : 'bg-blue text-white hover:bg-blue-hover'
          }`}
          onClick={() => next('button')}
          title={last ? undefined : 'Next step (→)'}
        >
          {finished && <IconCheck />}
          <span className="whitespace-nowrap">{finished ? 'All done' : last ? 'Finish' : nudge ? 'Next anyway' : 'Next'}</span>
        </button>
      </div>
    </div>
  )
}

export function Tray({ onCalibrate }: { onCalibrate: () => void }) {
  const step = useStore((s) => s.step)
  const calibrated = useStore((s) => s.pxPerMm !== null)
  const tray = assembly.steps[step].tray
  if (tray.length === 0) return null
  return (
    <section>
      <h2 className={heading}>You need</h2>
      <ul className="mt-2 border-t border-hairline">
        {tray.map(({ part: id, count }) => {
          const part = assembly.parts[id]
          return (
            <li key={id} className="border-b border-hairline py-2">
              <div className="flex min-h-9 items-center gap-3">
                <span className="w-9 shrink-0 text-lg font-bold tabular-nums">{count}×</span>
                {/* The same blue tag the part carries in the 3D view. */}
                {part.letter && (
                  <span className="flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full bg-blue px-1.5 text-base font-bold text-white">
                    {part.letter}
                  </span>
                )}
                <span className="min-w-0 flex-1 text-base">{part.name}</span>
              </div>
              {part.hardware && (
                <div className="mt-1 ml-12 flex flex-wrap items-end gap-x-4 gap-y-1 overflow-x-auto pb-1">
                  <TrueSize part={part} />
                  <button className="text-sm font-bold underline underline-offset-4" onClick={onCalibrate}>
                    {calibrated ? 'Recalibrate' : 'Show actual size'}
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** The step's checks as tappable rows. `alert` marks the unticked ones red (Next is waiting on them). */
function ChecklistRows({ alert }: { alert: boolean }) {
  const step = useStore((s) => s.step)
  const checked = useStore((s) => s.checked[s.step])
  const toggle = useStore((s) => s.toggleCheck)
  const items = assembly.steps[step].checklist
  return (
      <ul className="mt-2 border-t border-hairline">
        {items.map((label, i) => {
          const on = !!checked?.[i]
          return (
            <li key={i} className={`border-b border-hairline transition-colors duration-200 ${alert && !on ? 'bg-red-tint' : ''}`}>
              <label className="flex min-h-12 cursor-pointer items-center gap-4 px-2 py-2">
                <input type="checkbox" className="peer sr-only" checked={on} onChange={() => toggle(i)} />
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ink peer-focus-visible:ring-offset-2 ${
                    on ? 'border-blue bg-blue text-white' : alert ? 'border-red' : 'border-ink'
                  }`}
                >
                  {on && <IconCheck />}
                </span>
                <span className="text-base">{label}</span>
              </label>
            </li>
          )
        })}
      </ul>
  )
}

export function Checklist() {
  const step = useStore((s) => s.step)
  // Next was pressed on a watch-out step with checks still open: mark them red, in place.
  const alert = useStore((s) => s.nudged === s.step && !assembly.steps[s.step].checklist.every((_, i) => s.checked[s.step]?.[i]))
  const ref = useRef<HTMLElement>(null)
  // Only scrolls when the list is out of view; otherwise nothing moves.
  useEffect(() => {
    if (alert) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [alert])
  if (assembly.steps[step].checklist.length === 0) return null
  return (
    <section ref={ref}>
      <h2 className={`${heading} ${alert ? 'text-red' : ''}`} role={alert ? 'alert' : undefined}>
        {alert ? 'Check these first' : 'Done when'}
      </h2>
      <ChecklistRows alert={alert} />
    </section>
  )
}

export function AskBox({
  onAsk,
  pending,
  answer,
}: {
  onAsk: (q: string, how: 'text' | 'voice') => void
  pending: boolean
  answer: (Answer & { question: string }) | null
}) {
  const [q, setQ] = useState('')
  const record = useStore((s) => s.record)
  const [rated, setRated] = useState<string | null>(null)
  return (
    <section>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (!q.trim()) return
          onAsk(q.trim(), 'text')
          setQ('')
          setRated(null)
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Stuck? Ask a question"
          className="h-14 min-w-0 flex-1 rounded-full border border-ink-soft bg-canvas px-5 text-base placeholder:text-ink-soft focus-visible:border-ink"
          aria-label="Ask a question about this step"
        />
        <button className={`${pill} bg-ink text-white hover:bg-ink-hover`} disabled={pending}>
          {pending ? 'Asking…' : 'Ask'}
        </button>
      </form>
      {answer && (
        <div className="mt-3 rounded-lg bg-hover p-4" aria-live="polite">
          <p className="text-sm text-ink-soft">“{answer.question}”</p>
          <p className="mt-1 text-lg leading-snug">{answer.text}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="mr-auto text-sm text-ink-soft">
              {answer.source === 'llm' ? 'AI answer' : answer.source === 'faq' ? 'From this step’s notes' : 'No answer found'}
            </span>
            {(['up', 'down'] as const).map((r) => (
              <button
                key={r}
                className={`h-14 rounded-full border px-5 text-base font-bold transition-colors duration-150 ${
                  rated === r ? 'border-ink bg-ink text-white' : 'border-hairline hover:bg-canvas'
                }`}
                onClick={() => {
                  setRated(r)
                  record('answer_rating', { rating: r, question: answer.question, source: answer.source })
                }}
              >
                {r === 'up' ? 'Helpful' : 'Not helpful'}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
