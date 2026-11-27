import { describe, expect, it } from 'vitest'
import { parseAssembly } from '../data/schema'
import hutten from '../data/hutten.json'
import { parseCommand, hasWake } from '../voice/commands'
import { advanceUndo, bagFor, fittingsLine, backOnTrack, planUndo, startUndo, undoActionLabel, undoBanner, undoCaution, undoText } from './undo'

const a = parseAssembly(hutten)

describe('undo', () => {
  it('takes apart from the current step back to the chosen one', () => {
    expect(planUndo(3, 1)).toEqual([3, 2, 1])
    expect(planUndo(2, 2)).toEqual([2])
    expect(planUndo(1, 3)).toEqual([])
  })

  it('walks 4, 3, 2 and lands on step 2 to rebuild', () => {
    let u = startUndo(3, 1)!
    expect(undoBanner(u)).toBe('Undoing step 4 · 1 of 3 to take apart')
    expect(undoActionLabel(u.queue[0])).toBe('Step 4 undone, back to step 3')
    const seen = [u.queue[0]]
    for (;;) {
      const r = advanceUndo(u)
      if ('done' in r) {
        expect(r.done).toBe(1)
        break
      }
      u = r.next
      seen.push(u.queue[0])
    }
    expect(seen).toEqual([3, 2, 1])
    expect(backOnTrack(1)).toBe('Back on track. Redo step 2.')
  })

  it('names what to remove by letter, and warns on screws', () => {
    const screws = a.steps.findIndex((s) => s.id === 'screws-a')
    expect(undoText(a, screws)).toBe('Remove: 4 screws (D).')
    expect(undoCaution(a, screws)).toMatch(/slowly/)
    expect(undoText(a, 0)).toBe('Take off: post (A), loose rod (B) ×2.')
    expect(undoText(a, 1)).toBe('Take off: post (A).')
  })

  it('falls back to reversing the step when nothing new came in', () => {
    const turn = a.steps.findIndex((s) => s.id === 'turn-onto-side')
    expect(undoText(a, turn)).toMatch(/^Reverse this step: /)
  })
})

describe('parts bag', () => {
  it('lists this step’s parts first and every part in the box', () => {
    const screws = a.steps.findIndex((s) => s.id === 'screws-a')
    const bag = bagFor(a, screws)
    expect(bag[0].now).toBe(true)
    expect(bag.find((r) => r.id === 'screw')?.count).toBe(8)
    expect(bag.some((r) => r.id === 'key')).toBe(true)
    // What the box really holds: 3 ready-made shelves, one Allen key, and no loose rails or shelf rods.
    expect(bag.find((r) => r.id === 'shelf')?.count).toBe(3)
    expect(bag.find((r) => r.id === 'key')?.count).toBe(1)
    expect(bag.some((r) => r.id === 'rail' || r.id === 'shelfrod')).toBe(false)
  })
})

describe('interview task 2: which screws on step 2', () => {
  it('says step 2 needs no screws, and where they come in', () => {
    expect(fittingsLine(a, 1)).toBe('No screws in step 2, only 1 post (A). They come in at step 9.')
    expect(fittingsLine(a, 8)).toBe('Step 9 uses 4 screws (D). Tap it below to check its size.')
  })
  it('answers "which screw" on step 2 without the AI', () => {
    expect(a.steps[1].faq.some((f) => f.answer.startsWith('No screws in this step'))).toBe(true)
  })
})

describe('interview task 1: step 3 is about which way the post faces', () => {
  it('warns and checks the small holes face up', () => {
    expect(a.steps[2].warning).toMatch(/face UP/)
    expect(a.steps[2].checklist).toContain('The three small holes face up')
  })
})

describe('Hey IKEA', () => {
  it('works with or without the wake word', () => {
    expect(parseCommand('Hey IKEA, next step').type).toBe('next')
    expect(parseCommand('next').type).toBe('next')
    expect(hasWake('hey ikea')).toBe(true)
    expect(parseCommand('hey ikea').type).toBe('unknown')
  })

  it('hears mistakes and the parts bag', () => {
    expect(parseCommand('Hey IKEA, I made a mistake').type).toBe('undo')
    expect(parseCommand('show me the parts').type).toBe('parts')
  })
})

describe('interview task 3: hands busy, go back by voice', () => {
  it.each(['Hey IKEA, go back', 'go back', 'can you go back', 'how do I go back', 'previous step', 'Hey IKEA, back one step', 'Hey IKEA, go to the last step'])('“%s” means Back', (said) => {
    expect(parseCommand(said).type).toBe('back')
  })
  it('still treats a real question as Ask', () => {
    expect(parseCommand('Hey IKEA, which screw goes in the back of the frame').type).toBe('ask')
  })
  it.each(['um so what was I doing again with this thing', 'yeah hold on I will be back in a second', 'what is next for dinner tonight then', 'which screw goes here'])(
    'ignores room chatter without the wake word: “%s”',
    (said) => expect(parseCommand(said).type).toBe('unknown'),
  )
})
