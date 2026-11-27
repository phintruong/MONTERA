import { useCallback, useEffect, useState } from 'react'
import { Scene } from './scene/Scene'
import { view } from './scene/view'
import { assembly, loadFailed, study, useStore } from './store'
import { AskBox, Checklist } from './ui/Panel'
import { Calibrate } from './ui/TrueSize'
import { StudyBar } from './ui/Common'
import { IconBack, IconCheck, IconMic, IconMicOff, IconPause, IconPlay, IconSettings, IconWarning, IconBag } from './ui/icons'
import { useSwipeSteps } from './ui/mobile'
import { useGuide, type Panel } from './useGuide'
import { Notice, PartsBag, SettingsMenu, UndoCard, VoiceBanner, WhichStep, type MenuItem } from './ui/PhoneExtras'
import { isPaused, isTalking, onPaused, onTalking, pauseSpeech, resumeSpeech } from './voice/speech'

// Phone layout, kept deliberately plain (testers found the busier version cluttered):
//   one top bar (Home · Step N of M · settings), the 3D view with a single voice pill on it,
//   the step text, and one big Next. Parts bag and "Something's wrong" are one quiet line above Next;
//   everything else (sound, voice, replay, spread out, reset view, ask, actual size, restart) is in settings.
// Parts, the undo picker and Ask open inside the step card, never as a modal over Next.

/** Inside the MONTERA Expo app, which shows this page in a WebView and has its own home screen. */
const shell = (window as unknown as { ReactNativeWebView?: { postMessage: (m: string) => void } }).ReactNativeWebView
const goHome = () => shell?.postMessage(JSON.stringify({ type: 'montera-home' }))

type CardPanel = Panel | 'ask'

export function MobileApp() {
  const step = useStore((s) => s.step)
  const exploded = useStore((s) => s.exploded)
  const undo = useStore((s) => s.undo)
  // ?panel=parts (from the Expo app's "Identify the parts first") opens the parts bag straight away.
  const [panel, setPanel] = useState<CardPanel | null>(() => (new URLSearchParams(location.search).get('panel') === 'parts' ? 'parts' : null))
  const [settings, setSettings] = useState(false)
  const [micHelp, setMicHelp] = useState<string | null>(null)
  const [calibrating, setCalibrating] = useState(false)
  const [showLoadFailed, setShowLoadFailed] = useState(true)
  const [bagAt, setBagAt] = useState<string | undefined>(undefined)

  const openPanel = useCallback((p: CardPanel) => {
    setSettings(false)
    // Voice "show me the parts" and the button both open this step's screw, if it has one.
    if (p === 'parts') {
      const tray = assembly.steps[useStore.getState().step].tray
      setBagAt(tray.map((t) => t.part).find((id) => assembly.parts[id]?.hardware))
    }
    setPanel(p)
    useStore.getState().record('panel_open', { panel: p })
  }, [])
  // An answer arriving opens Ask; Next held on a watch-out step shows the checks inline (no panel needed).
  const onWantDetails = useCallback(() => {
    if (useStore.getState().nudged === null) setPanel('ask')
  }, [])
  useEffect(
    () =>
      useStore.subscribe((st, prev) => {
        if (st.step !== prev.step || (st.undo && !prev.undo)) setPanel(null)
      }),
    [],
  )
  const { runAsk, pending, answer, voice, speechOn, toggleSpeech, toggleMic, micOn, started, begin, feedback } = useGuide(onWantDetails, openPanel)
  const swipe = useSwipeSteps()
  const s = assembly.steps[step]
  const nudge = useStore((st) => st.nudged === st.step && !s.checklist.every((_, i) => st.checked[st.step]?.[i]))
  // A2 F-02: on a screw step the parts entry says so, in yellow, and opens that screw at 1:1.
  const stepFitting = s.tray.map((t) => t.part).find((id) => assembly.parts[id]?.hardware)

  const menu: MenuItem[] = [
    { label: 'Read steps aloud', on: speechOn, onClick: toggleSpeech },
    ...(voice.supported ? [{ label: 'Voice control (“Hey IKEA”)', on: micOn, onClick: toggleMic }] : []),
    { label: 'Replay this step', onClick: () => useStore.getState().replay('menu') },
    { label: exploded ? 'Put the parts back' : 'Spread out the parts', onClick: () => useStore.getState().toggleExplode('menu') },
    { label: 'Reset the view', onClick: () => view.reset() },
    { label: 'Ask a question', onClick: () => openPanel('ask') },
    { label: 'Set actual size (bank card)', onClick: () => setCalibrating(true) },
  ]

  return (
    <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-canvas pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] landscape:flex-row">
      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* One bar: where you are, and the way out. */}
        <header className="flex shrink-0 items-center gap-1 border-b border-hairline px-1.5 pt-[max(0.125rem,env(safe-area-inset-top))] pb-0.5">
          {shell ? (
            <button className="inline-flex h-9 shrink-0 items-center gap-0.5 pr-2 text-sm font-bold" onClick={goHome} aria-label="Back to MONTERA home">
              <IconBack /> Home
            </button>
          ) : (
            <span className="w-2" />
          )}
          <p className="min-w-0 flex-1 truncate text-center text-sm">
            <span className="font-bold">
              Step {step + 1} of {assembly.steps.length}
            </span>
            {!shell && <span className="text-ink-soft"> · {assembly.product.name}</span>}
          </p>
          {/* The place to talk: always in the bar, saying whether it listens (testers couldn't find voice). */}
          <button
            className={`relative inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-2.5 text-sm font-bold ${
              !voice.supported ? 'text-ink-soft' : started && micOn ? 'bg-blue text-white' : 'border border-ink text-ink active:bg-hover'
            }`}
            onClick={() => {
              setSettings(false)
              if (!voice.supported) {
                setMicHelp('Voice isn’t available here. Use the buttons, or open the guide in Safari or Chrome.')
                return
              }
              if (voice.blocked) {
                setMicHelp('The microphone is blocked. Allow it in Settings → MONTERA (Microphone and Speech Recognition), then tap the mic again.')
                toggleMic()
                return
              }
              setMicHelp(null)
              if (!started) begin('mic_button')
              else toggleMic()
            }}
            data-voice-toggle
            aria-pressed={started && micOn}
            aria-label={!voice.supported ? 'Voice not available' : started && micOn ? 'Voice on: tap to turn off' : 'Turn on voice'}
          >
            {started && micOn && voice.supported ? <IconMic /> : <IconMicOff />}
            {started && micOn && voice.supported ? (voice.listening ? 'Listening' : 'Voice on') : 'Voice'}
            {started && micOn && voice.listening && <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-yellow" aria-hidden />}
          </button>
          <button
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${settings ? 'bg-ink text-white' : 'text-ink active:bg-hover'}`}
            onClick={() => setSettings((v) => !v)}
            aria-expanded={settings}
            aria-label="Settings"
          >
            <IconSettings />
          </button>
        </header>
        {settings && <SettingsMenu onClose={() => setSettings(false)} items={menu} />}
        {micHelp && (
          <div className="flex items-start gap-2 border-b border-hairline bg-canvas px-4 py-2" role="status">
            <p className="flex-1 text-sm">{micHelp}</p>
            <button className="h-8 px-2 text-sm font-bold underline underline-offset-4" onClick={() => setMicHelp(null)}>
              OK
            </button>
          </div>
        )}

        {/* The 3D view, with only the voice pill on it. */}
        <div className="relative min-h-0 flex-1">
          <Scene />
          {loadFailed && showLoadFailed && (
            <p className="absolute inset-x-2 top-2 z-10 flex items-start gap-2 rounded-lg border border-ink bg-canvas py-1.5 pr-1.5 pl-3 text-sm" role="alert">
              <span className="py-1">Couldn’t open “{loadFailed}”. Showing the {assembly.product.name}.</span>
              <button className="h-8 shrink-0 rounded-full px-3 font-bold" onClick={() => setShowLoadFailed(false)}>
                OK
              </button>
            </p>
          )}
          <div className={`pointer-events-none absolute inset-x-2 flex justify-start ${study.enabled ? 'top-14' : 'top-2'}`}>
            {started && (
              <VoicePill supported={voice.supported} listening={voice.listening} heard={voice.heard} feedback={feedback} micOn={micOn} />
            )}
          </div>
          {study.enabled && <StudyBar className="top-2 left-2" />}
        </div>
      </div>

      {/* The step card. Swipe sideways to change step. */}
      <section
        className={`flex shrink-0 touch-pan-y flex-col border-t border-hairline bg-canvas landscape:max-h-none landscape:w-[46%] landscape:border-t-0 landscape:border-l ${
          panel ? 'max-h-[62dvh]' : 'max-h-[48dvh]'
        }`}
        {...(undo ? {} : swipe)}
      >
        {undo ? (
          <UndoCard />
        ) : (
          <>
            <Notice key={step} />
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4">
              <h1 className="text-base leading-tight font-bold">{s.title}</h1>
              <p className="mt-2 text-[15px] leading-relaxed">{s.instruction}</p>
              {s.warning && (
                <div className="mt-3 flex items-start gap-2 rounded-lg bg-yellow px-3 py-2.5" role="alert">
                  <span className="shrink-0 scale-75">
                    <IconWarning />
                  </span>
                  <p className="text-sm leading-snug font-bold">{s.warning}</p>
                </div>
              )}
              {/* Checks only appear when they matter: Next was pressed with them still open. */}
              {nudge && (
                <div className="mt-3">
                  <Checklist />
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
                  ) : panel === 'undo' ? (
                    <WhichStep onClose={() => setPanel(null)} />
                  ) : (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <h2 className="text-base font-bold">Ask about this step</h2>
                        <button className="h-11 px-2 text-base font-bold underline underline-offset-4" onClick={() => setPanel(null)}>
                          Close
                        </button>
                      </div>
                      <AskBox onAsk={runAsk} pending={pending} answer={answer?.step === step ? answer : null} />
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="shrink-0 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {/* One quiet line of help (A2: parts from step 1, "Something's wrong" for undo). */}
              {!panel && (
                <div className="mb-3 flex items-center justify-between gap-2">
                  {stepFitting ? (
                    <button
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-yellow px-3 text-sm font-bold whitespace-nowrap"
                      onClick={() => openPanel('parts')}
                    >
                      <IconBag />
                      Check the {assembly.parts[stepFitting].name.toLowerCase()}
                    </button>
                  ) : (
                    <button className="inline-flex h-9 items-center gap-1.5 px-1 text-sm font-bold whitespace-nowrap" onClick={() => openPanel('parts')}>
                      <IconBag />
                      Parts bag
                    </button>
                  )}
                  <button className="h-9 px-1 text-sm font-bold whitespace-nowrap text-ink underline underline-offset-4" onClick={() => openPanel('undo')}>
                    Something’s wrong?
                  </button>
                </div>
              )}
              <NextBar />
            </div>
          </>
        )}
      </section>

      {calibrating && <Calibrate onClose={() => setCalibrating(false)} />}
    </div>
  )
}

/**
 * The single pill on the 3D view. While the app reads a step aloud it is the pause button; otherwise
 * it is the "Hey IKEA" status (listening, heard, acting, didn't catch that).
 */
function VoicePill({
  supported,
  listening,
  heard,
  feedback,
  micOn,
}: {
  supported: boolean
  listening: boolean
  heard: string
  feedback: Parameters<typeof VoiceBanner>[0]['feedback']
  micOn: boolean
}) {
  const [talking, setTalking] = useState(isTalking)
  const [paused, setPaused] = useState(isPaused)
  useEffect(() => onTalking(setTalking), [])
  useEffect(() => onPaused(setPaused), [])
  if ((talking || paused) && !feedback) {
    return (
      <button
        className={`pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-full pr-3 pl-2.5 text-sm font-bold ${
          paused ? 'bg-blue text-white' : 'bg-ink text-white'
        }`}
        onClick={() => {
          if (paused) resumeSpeech()
          else pauseSpeech()
          useStore.getState().record(paused ? 'speech_resume' : 'speech_pause', { how: 'button' })
        }}
        aria-label={paused ? 'Resume reading the step aloud' : 'Pause reading the step aloud'}
      >
        {paused ? <IconPlay /> : <IconPause />}
        {paused ? 'Paused · tap to resume' : 'Reading · tap to pause'}
      </button>
    )
  }
  if (!supported) return null
  return <VoiceBanner listening={listening} heard={heard} feedback={feedback} micOn={micOn} />
}

/** Back and one big Next. Next goes straight on, except it holds once on a watch-out step with open checks. */
function NextBar() {
  const step = useStore((s) => s.step)
  const checked = useStore((s) => s.checked[s.step])
  const nudged = useStore((s) => s.nudged)
  const finished = useStore((s) => s.finished)
  const { back, next } = useStore.getState()
  const items = assembly.steps[step].checklist
  const last = step === assembly.steps.length - 1
  const nudge = nudged === step && !items.every((_, i) => checked?.[i])

  return (
    <div className="flex items-center gap-2">
      <button
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-hairline text-ink active:bg-hover disabled:text-hairline"
        onClick={() => back('button')}
        disabled={step === 0}
        aria-label="Previous step"
      >
        <IconBack />
      </button>
      <button
        className={`inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full text-base font-bold select-none ${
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
