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
import { useGuide, type Panel } from './useGuide'
import { Notice, PartsBag, SettingsMenu, UndoCard, VoiceBanner, WhichStep } from './ui/PhoneExtras'
import { IconBag, IconPause, IconPlay, IconSettings } from './ui/icons'
import { isPaused, isTalking, onPaused, onTalking, pauseSpeech, resumeSpeech } from './voice/speech'

// Phone layout. Fixed sizes for one shape of screen instead of the desktop panel squeezed down:
// a thin top bar, the 3D view taking what's left, and a short step card with the controls.
// Parts, checks and Ask open inside the step card when wanted.

const iconBtn =
  'relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors duration-150'
const off = 'border-hairline bg-canvas text-ink active:bg-hover'
const on = 'border-ink bg-ink text-white'

export function MobileApp() {
  const step = useStore((s) => s.step)
  const exploded = useStore((s) => s.exploded)
  const [details, setDetails] = useState(false)
  // What the step card shows below the instruction: the step's details, the parts bag, or the undo picker.
  const [panel, setPanel] = useState<Panel | null>(null)
  const [settings, setSettings] = useState(false)
  const undo = useStore((s) => s.undo)
  const [bagAt, setBagAt] = useState<string | undefined>(undefined)
  const openPanel = useCallback((p: Panel) => {
    setDetails(false)
    // Voice "show me the parts" and the button both open this step's screw, if it has one.
    if (p === 'parts') {
      const tray = assembly.steps[useStore.getState().step].tray
      setBagAt(tray.map((t) => t.part).find((id) => assembly.parts[id]?.hardware))
    }
    setPanel(p)
    useStore.getState().record('panel_open', { panel: p })
  }, [])
  const [calibrating, setCalibrating] = useState(false)
  const [showLoadFailed, setShowLoadFailed] = useState(true)
  const openDetails = useCallback(() => setDetails(true), [])
  // A new step starts with the card short again.
  useEffect(
    () =>
      useStore.subscribe((st, prev) => {
        if (st.step !== prev.step) setDetails(false)
        if (st.undo && !prev.undo) setPanel(null)
      }),
    [],
  )
  const { runAsk, pending, answer, voice, speechOn, toggleSpeech, toggleMic, micOn, started, begin, feedback } = useGuide(openDetails, openPanel)
  const swipe = useSwipeSteps()
  const touchSeen = useTouchHintSeen()
  const s = assembly.steps[step]
  // A2 F-02: on a screw step the button says so and opens that screw at 1:1 straight away.
  const stepFitting = s.tray.map((t) => t.part).find((id) => assembly.parts[id]?.hardware)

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
            className={`${iconBtn} ${settings ? on : off}`}
            onClick={() => setSettings((v) => !v)}
            aria-expanded={settings}
            aria-label="Settings"
          >
            <IconSettings />
          </button>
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
        {settings && (
          <SettingsMenu
            onClose={() => setSettings(false)}
            onCalibrate={() => {
              setSettings(false)
              setCalibrating(true)
            }}
          />
        )}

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

          {/* Top-left of the 3D view: the "Hey IKEA" banner, always saying whether the mic is listening (A2 F-03). */}
          {started && (
            <div className={`pointer-events-none absolute right-16 left-2 flex flex-wrap items-center gap-2 ${study.enabled ? 'top-14' : 'top-2'}`}>
              {voice.supported && <VoiceBanner listening={voice.listening} heard={voice.heard} feedback={feedback} micOn={micOn} />}
              <PauseReading />
            </div>
          )}

          {/* Bottom-left of the 3D view: the voice start or gesture hint. */}
          <div className="pointer-events-none absolute inset-x-2 bottom-2 flex justify-start">
            {!started ? (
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

      {/* Step card: sized to its text, controls pinned at the foot and always reachable. Parts, checks
          and Ask open inside it (never a modal over the controls). Swipe sideways to change step. */}
      <section
        className={`flex shrink-0 touch-pan-y flex-col border-t border-hairline bg-canvas landscape:max-h-none landscape:w-[46%] landscape:border-t-0 landscape:border-l ${
          details || panel ? 'max-h-[62dvh]' : undo ? 'max-h-[56dvh]' : 'max-h-[52dvh]'
        }`}
        {...(undo ? {} : swipe)}
      >
        {undo ? (
          <UndoCard />
        ) : (
        <>
        <Notice key={step} />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-2">
          <p className="text-sm text-ink-soft">
            Step {step + 1} of {assembly.steps.length}
          </p>
          <h1 className="text-lg leading-tight font-bold">{s.title}</h1>
          <p className="mt-1 text-base leading-snug">{s.instruction}</p>
          {s.warning && (
            <div className="mt-2 flex items-start gap-2 rounded-lg bg-yellow px-3 py-2" role="alert">
              <span className="shrink-0 scale-75">
                <IconWarning />
              </span>
              <p className="text-sm leading-snug font-bold">{s.warning}</p>
            </div>
          )}
          {/* A2 F-02 / IMP-6: the parts bag and "Measure a screw" are a labelled button from step 1, not a small pill.
              "Something's wrong" starts the undo flow (F-05). */}
          {!panel && (
            <div className="mt-3 flex gap-2">
              <button
                className={`inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full px-2 text-base font-bold whitespace-nowrap ${
                  step === 0 || stepFitting ? 'bg-yellow text-ink' : 'border border-ink text-ink active:bg-hover'
                }`}
                onClick={() => openPanel('parts')}
              >
                <IconBag />
                {stepFitting ? `Check the ${assembly.parts[stepFitting].name.toLowerCase()}` : 'Parts bag'}
              </button>
              <button
                className="inline-flex h-12 flex-1 items-center justify-center rounded-full border border-ink px-2 text-base font-bold whitespace-nowrap text-ink active:bg-hover"
                onClick={() => openPanel('undo')}
              >
                Something’s wrong
              </button>
            </div>
          )}
          {panel && (
            <div className="mt-3 border-t border-hairline pt-3 pb-3">
              {panel === 'parts' ? (
                <PartsBag
                  initial={bagAt}
                  onClose={() => {
                    setPanel(null)
                    setBagAt(undefined)
                  }}
                  onCalibrate={() => setCalibrating(true)}
                />
              ) : (
                <WhichStep onClose={() => setPanel(null)} />
              )}
            </div>
          )}
          {details && !panel && (
            <div className="mt-4 flex flex-col gap-5 border-t border-hairline pt-3 pb-3" id="step-details">
              <Tray onCalibrate={() => setCalibrating(true)} />
              <Checklist />
              <AskBox onAsk={runAsk} pending={pending} answer={answer?.step === step ? answer : null} />
            </div>
          )}
        </div>
        <div className="shrink-0 border-t border-hairline px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <MobileControls
            details={details}
            onDetails={() => {
              setPanel(null)
              setDetails((d) => !d)
            }}
          />
        </div>
        </>
        )}
      </section>

      {calibrating && <Calibrate onClose={() => setCalibrating(false)} />}
    </div>
  )
}

/** Pause the read-aloud mid-sentence and carry on later. Only there while the app is talking or paused. */
function PauseReading() {
  const [talking, setTalking] = useState(isTalking)
  const [paused, setPaused] = useState(isPaused)
  useEffect(() => onTalking(setTalking), [])
  useEffect(() => onPaused(setPaused), [])
  if (!talking && !paused) return null
  return (
    <button
      className={`pointer-events-auto inline-flex h-10 items-center gap-2 rounded-full pr-4 pl-3 text-base font-bold ${
        paused ? 'bg-blue text-white' : 'border border-ink bg-canvas text-ink active:bg-hover'
      }`}
      onClick={() => {
        if (paused) resumeSpeech()
        else pauseSpeech()
        useStore.getState().record(paused ? 'speech_resume' : 'speech_pause', { how: 'button' })
      }}
      aria-label={paused ? 'Resume reading the step aloud' : 'Pause reading the step aloud'}
    >
      {paused ? <IconPlay /> : <IconPause />}
      {paused ? 'Resume reading' : 'Pause reading'}
    </button>
  )
}

function MobileControls({ details, onDetails }: { details: boolean; onDetails: () => void }) {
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
      <button
        className={`${btn} ${details ? on : nudge ? 'border-red text-red' : ''}`}
        onClick={onDetails}
        aria-expanded={details}
        aria-controls="step-details"
        aria-label={`Parts, checks and ask (${ticked} of ${items.length} checked)`}
      >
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
        className={`inline-flex h-14 flex-1 items-center justify-center gap-2 rounded-full text-lg font-bold select-none ${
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
