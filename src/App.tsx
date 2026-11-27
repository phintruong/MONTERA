import { useCallback, useState } from 'react'
import { Scene } from './scene/Scene'
import { view } from './scene/view'
import { assembly, loadFailed, study, useStore } from './store'
import { AskBox, Checklist, Controls, StepHeader, Tray } from './ui/Panel'
import { Calibrate } from './ui/TrueSize'
import { IconExplode, IconMic, IconMicOff, IconRecenter, IconSpeaker, IconSpeakerOff } from './ui/icons'
import { useSwipeSteps, useTouchHintSeen } from './ui/mobile'
import { PaperStudy } from './ui/PaperStudy'
import { ProductPicker, StudyBar } from './ui/Common'
import { MobileApp } from './MobileApp'
import { isPhone, useGuide } from './useGuide'

const toggle =
  'inline-flex h-14 min-w-14 items-center justify-center gap-2 rounded-full border px-4 text-base font-bold transition-colors duration-150 roomy:px-5'

// Chosen once at load: phones get their own layout rather than a squeezed desktop one.
const PHONE = isPhone()

// The paper-manual study condition gets its own experimenter screen and never loads the 3D guide.
export default function Root() {
  if (study.enabled && study.cond === 'paper') return <PaperStudy />
  return PHONE ? <MobileApp /> : <App />
}

function App() {
  const step = useStore((s) => s.step)
  const exploded = useStore((s) => s.exploded)
  const [calibrating, setCalibrating] = useState(false)
  const [showLoadFailed, setShowLoadFailed] = useState(true)
  const [sheetOpen, setSheetOpen] = useState(true)
  const [micHelp, setMicHelp] = useState<string | null>(null)
  const openSheet = useCallback(() => setSheetOpen(true), [])
  const { runAsk, pending, answer, voice, speechOn, toggleSpeech, toggleMic, micOn } = useGuide(openSheet)
  const swipe = useSwipeSteps()

  return (
    // Safe-area padding keeps controls clear of notches and rounded corners (viewport-fit=cover).
    <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-canvas pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] side:flex-row">
      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* Phones: a solid bar above the 3D view, so nothing covers the model. Side by side: floats over it. */}
        <header className="relative z-10 flex shrink-0 items-start gap-2 border-b border-hairline bg-canvas px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 side:pointer-events-none side:absolute side:inset-x-0 side:top-0 side:justify-between side:gap-3 side:border-0 side:bg-transparent side:p-6 short:side:p-3">
          <div className="pointer-events-auto min-w-0 flex-1 side:flex-none">
            {/* Study sessions are pinned to one product: a stray switch would reload and lose the log. */}
            {study.enabled ? (
              <p className="flex h-14 items-center truncate text-lg font-bold tracking-[-0.01em]">{assembly.product.name}</p>
            ) : (
              <ProductPicker />
            )}
            {/* Phones show "Step 1 of 4" in the panel instead. */}
            <ol className="pointer-events-auto mt-1 hidden gap-1 pl-1 side:flex short:hidden" aria-label={`Step ${step + 1} of ${assembly.steps.length}`}>
              {assembly.steps.map((st, i) => (
                <li key={st.id}>
                  {/* A timeline, not just progress: click a step to go back to it (or ahead, mid-build). */}
                  <button
                    className="group flex h-8 items-center"
                    onClick={() => useStore.getState().goTo(i, 'timeline')}
                    title={`Step ${i + 1}: ${st.title}`}
                    aria-label={`Go to step ${i + 1}: ${st.title}`}
                    aria-current={i === step ? 'step' : undefined}
                  >
                    <span
                      className={`h-2 rounded-full transition-all duration-300 group-hover:h-3 ${assembly.steps.length > 6 ? 'w-4 roomy:w-6' : 'w-8'} ${i === step ? 'bg-yellow' : i < step ? 'bg-ink' : 'bg-hairline group-hover:bg-ink-soft'}`}
                    />
                  </button>
                </li>
              ))}
            </ol>
          </div>
          <div className="pointer-events-auto flex shrink-0 justify-end gap-2">
            <button
              className={`${toggle} ${speechOn ? 'border-ink bg-ink text-white' : 'border-hairline bg-canvas hover:bg-hover'}`}
              onClick={toggleSpeech}
              aria-pressed={speechOn}
              aria-label={speechOn ? 'Read steps aloud: on' : 'Read steps aloud: off'}
            >
              {speechOn ? <IconSpeaker /> : <IconSpeakerOff />}
              <span className="hidden roomy:inline" aria-hidden>
                {speechOn ? 'Sound on' : 'Sound off'}
              </span>
            </button>
            {/* Always shown, so people can find voice; where the browser can't do it, a tap says why. */}
            {(
              <button
                className={`${toggle} relative ${micOn && voice.supported ? 'border-ink bg-ink text-white' : 'border-hairline bg-canvas hover:bg-hover'}`}
                onClick={() => {
                  if (!voice.supported) {
                    setMicHelp('This browser can’t hear you. Open the guide in Chrome, Edge or Safari, or on your phone.')
                    return
                  }
                  setMicHelp(null)
                  toggleMic()
                }}
                aria-pressed={micOn}
                aria-label={voice.blocked ? 'Microphone blocked: tap to try again' : micOn ? 'Voice control: on' : 'Voice control: off'}
              >
                {micOn ? <IconMic /> : <IconMicOff />}
                <span className="hidden roomy:inline" aria-hidden>
                  {!voice.supported ? 'Mic' : voice.blocked ? 'Mic blocked' : micOn ? (voice.listening ? 'Listening' : 'Mic on') : 'Mic off'}
                </span>
                {/* Yellow dot: hearing right now (it goes out while the app talks). */}
                {micOn && voice.listening && (
                  <span className="absolute top-2 right-2 h-2.5 w-2.5 animate-pulse rounded-full bg-yellow roomy:static" aria-hidden />
                )}
              </button>
            )}
            <button
              className={`${toggle} ${exploded ? 'border-ink bg-ink text-white' : 'border-hairline bg-canvas hover:bg-hover'}`}
              onClick={() => useStore.getState().toggleExplode('button')}
              aria-pressed={exploded}
              aria-label="Spread out the parts"
            >
              <IconExplode />
              <span className="hidden roomy:inline" aria-hidden>
                Spread out
              </span>
            </button>
          </div>
        </header>
        {micHelp && (
          <div className="relative z-20 mx-3 mt-2 flex items-start gap-2 rounded-lg border border-ink bg-canvas px-3 py-2 side:absolute side:top-24 side:right-6 side:left-auto side:max-w-sm" role="status">
            <p className="flex-1 text-sm">{micHelp}</p>
            <button className="h-8 px-2 text-sm font-bold underline underline-offset-4" onClick={() => setMicHelp(null)}>
              OK
            </button>
          </div>
        )}

        {/* 3D viewport */}
        <div className="relative min-h-0 flex-1">
          <Scene />

          {loadFailed && showLoadFailed && (
            <p
              className="absolute inset-x-3 top-3 z-10 flex items-start gap-3 rounded-lg border border-ink bg-canvas py-2 pr-2 pl-4 text-base side:top-auto side:right-auto side:bottom-24 side:left-6 side:max-w-[22rem]"
              role="alert"
            >
              <span className="py-1">
                Couldn’t open “{loadFailed}”. Showing the {assembly.product.name} instead.
              </span>
              <button
                className="h-10 shrink-0 rounded-full px-3 font-bold transition-colors duration-150 hover:bg-hover"
                onClick={() => setShowLoadFailed(false)}
              >
                OK
              </button>
            </p>
          )}

          {!(voice.listening && voice.heard) && <ViewHint />}

          {voice.listening && voice.heard && (
            <p className="absolute bottom-3 left-3 max-w-[80%] rounded-full bg-ink px-5 py-3 text-base text-white side:bottom-6 side:left-6">
              “{voice.heard}”
            </p>
          )}

          {study.enabled && <StudyBar />}
        </div>
      </div>

      {/* Panel: bottom sheet on phones, sidebar when side by side. Step controls stay pinned at its foot. */}
      <aside
        className={`flex min-h-0 shrink-0 flex-col border-t border-hairline bg-canvas side:h-full side:max-h-none side:w-[440px] side:border-t-0 side:border-l short:side:w-[min(400px,50vw)] ${
          sheetOpen ? 'max-h-[46dvh]' : 'max-h-[34dvh]'
        }`}
      >
        <button
          className="flex h-8 w-full shrink-0 items-center justify-center side:hidden"
          onClick={() => setSheetOpen((o) => !o)}
          aria-label={sheetOpen ? 'Show less' : 'Show more'}
          aria-expanded={sheetOpen}
        >
          <span className="h-1.5 w-12 rounded-full bg-hairline" />
        </button>
        {/* pan-y: the browser scrolls vertically and leaves sideways drags to the swipe handler. */}
        <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain" {...swipe}>
          <div className="flex flex-col gap-5 px-4 pb-5 side:px-8 side:pt-8 short:side:px-5 short:side:pt-4">
            <StepHeader compact={!sheetOpen} />
          </div>
          <div className={`flex flex-col gap-6 px-4 pt-1 pb-6 side:flex side:px-8 short:side:px-5 ${sheetOpen ? '' : 'hidden'}`}>
            <Tray onCalibrate={() => setCalibrating(true)} />
            <Checklist />
            <AskBox onAsk={runAsk} pending={pending} answer={answer?.step === step ? answer : null} />
          </div>
        </div>
        <div className="shrink-0 border-t border-hairline bg-canvas px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] side:px-8 side:pb-6 short:side:px-5 short:side:pt-2 short:side:pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <Controls />
        </div>
      </aside>

      {calibrating && <Calibrate onClose={() => setCalibrating(false)} />}
    </div>
  )
}

/** Over the 3D view: put the camera back where the step wants it, and how to move it. */
function ViewHint() {
  const touchSeen = useTouchHintSeen()

  return (
    <>
      {/* Phones: an icon button in the free top-right corner of the 3D view. Side by side: labelled, bottom-left. */}
      <button
        className="absolute top-3 right-3 inline-flex h-12 w-12 items-center justify-center rounded-full border border-hairline bg-canvas transition-colors duration-150 hover:bg-hover side:top-auto side:right-auto side:bottom-6 side:left-6 side:h-14 side:w-auto side:gap-2 side:px-5 side:text-base side:font-bold short:side:bottom-3 short:side:left-3"
        onClick={() => view.reset()}
        aria-label="Reset view"
      >
        <IconRecenter />
        <span className="hidden side:inline">Reset view</span>
      </button>
      {/* How to move the view: a solid pill (never loose text over the model), gone after the first drag. */}
      {!touchSeen && (
        <p className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-ink px-4 py-2 text-base whitespace-nowrap text-white side:bottom-[30px] side:left-48 short:side:bottom-[18px] short:side:left-44">
          <span className="pointer-fine:hidden">Drag to turn · pinch to zoom</span>
          <span className="hidden pointer-fine:inline">Drag to turn · right-drag to move · scroll to zoom</span>
        </p>
      )}
    </>
  )
}
