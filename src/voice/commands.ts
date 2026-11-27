export type Command =
  | { type: 'next' | 'back' | 'replay' | 'done' | 'explode' | 'pause' | 'undo' | 'parts' | 'unknown' }
  | { type: 'ask'; text: string }

const QUESTION_START = /^(which|what|where|how|why|is|does|do|can|should|when)\b/

/** "Hey IKEA" (and how recognisers tend to spell it) at the start of an utterance. */
export const WAKE = /^(hey|hi|ok|okay)\s+(ikea|i kea|ikeya|ikia|aikea|i care|eye kia)\b\s*/

/** Whether the utterance opens with the wake word. Commands work with or without it. */
export const hasWake = (said: string) => WAKE.test(normalise(said))

const normalise = (said: string) => said.toLowerCase().replace(/[^\w\s']/g, ' ').replace(/\s+/g, ' ').trim()

export function parseCommand(said: string): Command {
  const all = normalise(said)
  const wake = WAKE.test(all)
  const s = all.replace(WAKE, '')
  if (!s) return { type: 'unknown' }
  const words = s.split(' ').length
  const ask = s.match(/^(question|hey guide|ask)\s+(.+)/)
  if (ask) return { type: 'ask', text: ask[2] }
  // Without "Hey IKEA" only a short phrase counts ("next", "go back", "how do I go back"). A longer sentence
  // is someone talking in the room, and words like "again" or "back" in it must not move the steps.
  if (!wake && words > 5) return { type: 'unknown' }
  // Short navigation wins over the question check: "can you go back", "how do I go back" mean Back.
  const short = words <= 6
  if (/\b(mistake|wrong|undo|messed up|take (it )?apart)\b/.test(s)) return { type: 'undo' }
  if (short && /\b(go back|back|previous|last step)\b/.test(s)) return { type: 'back' }
  if (short && /\b(next|continue|forward)\b/.test(s)) return { type: 'next' }
  if (short && /\b(again|replay|repeat)\b/.test(s)) return { type: 'replay' }
  // Questions need the wake word too, so a conversation nearby doesn't get answered.
  if (wake && QUESTION_START.test(s) && words >= 3) return { type: 'ask', text: s }
  if (/\b(parts|bag|screws|fittings)\b/.test(s)) return { type: 'parts' }
  if (/\b(again|replay|repeat)\b/.test(s)) return { type: 'replay' }
  if (/\b(back|previous|go back)\b/.test(s)) return { type: 'back' }
  if (/\b(next|continue|forward)\b/.test(s)) return { type: 'next' }
  if (/\b(done|finished|check|checked|ok done)\b/.test(s)) return { type: 'done' }
  if (/\b(explode|exploded|apart|pull apart)\b/.test(s)) return { type: 'explode' }
  if (/\b(stop|pause|wait)\b/.test(s)) return { type: 'pause' }
  return { type: 'unknown' }
}
