import { useCallback, useEffect, useState } from 'react'
import { Scene } from './scene/Scene'
import { view } from './scene/view'
import { assembly, loadFailed, study, useStore } from './store'
import { AskBox, Checklist, Tray } from './ui/Panel'
import { Calibrate } from './ui/TrueSize'
import { ProductPicker, StudyBar } from './ui/Common'
import {
  IconBack,
  IconCheck,
  IconClose,
  IconExplode,
  IconList,
  IconMic,
  IconMicOff,
  IconRecenter,
  IconReplay,
  IconSpeaker,
  IconSpeakerOff,
  IconWarning,
} from './ui/icons'
import { useSwipeSteps, useTouchHintSeen } from './ui/mobile'
import { useGuide } from './useGuide'

// Phone layout. Fixed sizes for one shape of screen instead of the desktop panel squeezed down:
// a thin top bar, the 3D view taking what's left, and a short step card with the controls.
// Parts, checks and Ask live in a sheet that only opens when wanted.

const iconBtn =
  'relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors duration-150'
const off = 'border-hairline bg-canvas text-ink active:bg-hover'
const on = 'border-ink bg-ink text-white'

export function MobileApp() {
  const step = useStore((s) => s.step)
  const exploded = useStore((s) => s.exploded)
  const [details, setDetails] = useState(false)
  const [calibrating, setCalibrating] = useState(false)
  const [showLoadFailed, setShowLoadFailed] = useState(true)
  const openDetails = useCallback(() => setDetails(true), [])
  const { runAsk, pending, answer, voice, speechOn, toggleSpeech, toggleMic, micOn, started, begin } = useGuide(openDetails)
  const swipe = useSwipeSteps()
  const touchSeen = useTouchHintSeen()
  const s = assembly.steps[step]

  return (
    <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-canvas pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] landscape:flex-row">
      <div className="relative flex min-h-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center gap-2 border-b border-hairline px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
          <div className="min-w-0 flex-1">
            {study.enabled ? (
              <p className="truncate text-base font-bold">{assembly.product.name}</p>
            ) : (
              <ProductPicker compact />
            )}
          </div>
          <button
            className={`${iconBtn} ${speechOn ? on : off}`}
            onClick={toggleSpeech}
            aria-pressed={speechOn}
            aria-label={speechOn ? 'Read steps aloud: on' : 'Read steps aloud: off'}
          >
            {speechOn ? <IconSpeaker /> : <IconSpeakerOff />}
          </button>
          {voice.supported && (
            <button
              className={`${iconBtn} ${micOn ? on : off}`}
              onClick={toggleMic}
              aria-pressed={micOn}
              aria-label={voice.blocked ? 'Microphone blocked: tap to try again' : micOn ? 'Voice control: on' : 'Voice control: off'}
            >
              {micOn ? <IconMic /> : <IconMicOff />}
              {micOn && voice.listening && (
                <span className="absolute top-1 right-1 h-2.5 w-2.5 animate-pulse rounded-full bg-yellow" aria-hidden />
              )}
            </button>
          )}
        </header>

        {/* 3D view: only two small buttons in its top-right corner, nothing over the middle. */}
        <div className="relative min-h-0 flex-1">
          <Scene />
          <div className="absolute top-2 right-2 flex flex-col gap-2">
            <button className={`${iconBtn} ${off}`} onClick={() => view.reset()} aria-label="Reset view">
              <IconRecenter />
            </button>
            <button
              className={`${iconBtn} ${exploded ? on : off}`}
              onClick={() => useStore.getState().toggleExplode('button')}
              aria-pressed={exploded}
              aria-label="Spread out the parts"
            >
              <IconExplode />
            </button>
          </div>

          {loadFailed && showLoadFailed && (
            <p className="absolute inset-x-2 top-2 right-16 z-10 flex items-start gap-2 rounded-lg border border-ink bg-canvas py-1.5 pr-1.5 pl-3 text-sm" role="alert">
              <span className="py-1">Couldn’t open “{loadFailed}”. Showing the {assembly.product.name}.</span>
              <button className="h-8 shrink-0 rounded-full px-3 font-bold" onClick={() => setShowLoadFailed(false)}>
                OK
              </button>
            </p>
          )}

          {/* Bottom-left of the 3D view: what the mic heard, else the voice start or gesture hint. */}
          <div className="pointer-events-none absolute inset-x-2 bottom-2 flex justify-start">
            {voice.listening && voice.heard ? (
              <p className="max-w-[85%] truncate rounded-full bg-ink px-3 py-1.5 text-sm text-white">“{voice.heard}”</p>
            ) : !started ? (
              <button
                className="pointer-events-auto inline-flex h-9 items-center gap-2 rounded-full bg-blue pr-4 pl-3 text-sm font-bold text-white"
                onClick={() => begin('start_button')}
              >
                <IconSpeaker />
                Tap to turn on voice
              </button>
            ) : (
              !touchSeen && <p className="rounded-full bg-ink px-3 py-1.5 text-sm text-white">Drag to turn · pinch to zoom</p>
            )}
          </div>

          {study.enabled && <StudyBar className="top-2 left-2" />}
        </div>
      </div>

      {/* Step card: one short block, sized to its text, controls at the foot. Swipe sideways to change step. */}
      <section
        className="flex max-h-[45dvh] shrink-0 touch-pan-y flex-col border-t border-hairline bg-canvas landscape:max-h-none landscape:w-[46%] landscape:border-t-0 landscape:border-l"
        {...swipe}
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3">
          <p className="text-sm text-ink-soft">
            Step {step + 1} of {assembly.steps.length}
          </p>
          <h1 className="text-lg leading-tight font-bold">{s.title}</h1>
          <p className="mt-1.5 text-base leading-snug">{s.instruction}</p>
          {s.warning && (
            <div className="mt-2 flex items-start gap-2 rounded-lg bg-yellow px-3 py-2" role="alert">
              <span className="shrink-0 scale-75">
                <IconWarning />
              </span>
              <p className="text-sm leading-snug font-bold">{s.warning}</p>
            </div>
          )}
        </div>
        <div className="shrink-0 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <MobileControls onDetails={() => setDetails(true)} />
        </div>
      </section>

      {details && (
        <DetailsSheet onClose={() => setDetails(false)}>
          <Tray onCalibrate={() => setCalibrating(true)} />
          <Checklist />
          <AskBox onAsk={runAsk} pending={pending} answer={answer?.step === step ? answer : null} />
        </DetailsSheet>
      )}
      {calibrating && <Calibrate onClose={() => setCalibrating(false)} />}
    </div>
  )
}

function MobileControls({ onDetails }: { onDetails: () => void }) {
  const step = useStore((s) => s.step)
  const checked = useStore((s) => s.checked[s.step])
  const nudged = useStore((s) => s.nudged)
  const finished = useStore((s) => s.finished)
  const { back, replay, next } = useStore.getState()
  const items = assembly.steps[step].checklist
  const ticked = items.filter((_, i) => checked?.[i]).length
  const last = step === assembly.steps.length - 1
  const nudge = nudged === step && ticked < items.length
  const btn = `${iconBtn} h-12 w-12 ${off} disabled:text-hairline`

  return (
    <div className="flex items-center gap-2">
      <button className={btn} onClick={() => back('button')} disabled={step === 0} aria-label="Previous step">
        <IconBack />
      </button>
      <button className={btn} onClick={() => replay('button')} aria-label="Replay step">
        <IconReplay />
      </button>
      <button className={`${btn} ${nudge ? 'border-red text-red' : ''}`} onClick={onDetails} aria-label={`Parts, checks and ask (${ticked} of ${items.length} checked)`}>
        <IconList />
        {items.length > 0 && (
          <span
            className={`absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold text-white ${
              ticked === items.length ? 'bg-blue' : nudge ? 'bg-red' : 'bg-ink'
            }`}
          >
            {ticked}/{items.length}
          </span>
        )}
      </button>
      <button
        className={`inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full text-base font-bold select-none ${
          finished ? 'bg-ink text-white' : nudge ? 'border border-ink text-ink' : 'bg-blue text-white active:bg-blue-hover'
        }`}
        onClick={() => next('button')}
      >
        {finished && <IconCheck />}
        {finished ? 'All done' : last ? 'Finish' : nudge ? 'Next anyway' : 'Next'}
      </button>
    </div>
  )
}

/** Parts, checks and Ask: a sheet over the bottom of the screen, closed by the X or a tap above it. */
function DetailsSheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-end bg-ink/30" onClick={onClose}>
      <div
        className="flex max-h-[80dvh] flex-col rounded-t-2xl bg-canvas pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] landscape:mx-auto landscape:w-[min(560px,100%)]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Parts, checks and ask"
      >
        <div className="flex shrink-0 items-center justify-between px-4 pt-3 pb-1">
          <p className="text-base font-bold">This step</p>
          <button className={`${iconBtn} ${off}`} onClick={onClose} aria-label="Close">
            <IconClose />
          </button>
        </div>
        <div className="flex min-h-0 flex-col gap-5 overflow-y-auto overscroll-contain px-4 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </div>
    </div>
  )
}
