import { describe, expect, it } from 'vitest'
import manifest from '../data/voice.json'
import { products } from '../data/products'
import { parseAssembly } from '../data/schema'
import { clipFor, clipIndex, spokenText } from './speech'
import { restartDelay } from './useVoice'

const sha1 = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('')
// Committed clips, by path (not loaded).
const mp3s = Object.keys(import.meta.glob('../../public/voice/*.mp3'))
const RECORDED = ['hutten-mini-1', 'hutten-mini-2', 'hutten-mini-3', 'hutten', 'lack']

describe('voice clips', () => {
  it('every manifest entry is named by the sha1 of its text, and its MP3 is committed', async () => {
    for (const [hash, clip] of Object.entries(manifest.clips)) {
      expect(await sha1(clip.text)).toBe(hash)
      expect(clip.file).toBe(`${hash}.mp3`)
      expect(mp3s).toContain(`../../public/voice/${clip.file}`)
    }
    expect(mp3s).toHaveLength(Object.keys(manifest.clips).length)
  })

  it.each(RECORDED)('every step of %s has a clip', (id) => {
    for (const step of parseAssembly(products[id]).steps) expect(clipFor(spokenText(step)), step.id).toBeDefined()
  })

  it('the minis share their clips', () => {
    const files = (id: string) => parseAssembly(products[id]).steps.map((s) => clipFor(spokenText(s)))
    expect(files('hutten-mini-2')).toEqual(files('hutten-mini-1'))
    expect(files('hutten-mini-3')).toEqual(files('hutten-mini-1'))
  })

  it('reads the warning after the instruction', () => {
    expect(spokenText({ instruction: 'Do it.', warning: 'Careful.' })).toBe('Do it. Careful.')
    expect(spokenText({ instruction: ' Do it. ' })).toBe('Do it.')
  })

  it('looks clips up by text under the base URL, and misses unknown text', () => {
    const idx = clipIndex({ clips: { abc: { file: 'abc.mp3', text: 'Hello.' } } }, '/app/')
    expect(idx.get('Hello.')).toBe('/app/voice/abc.mp3')
    expect(clipFor('Not a recorded line.')).toBeUndefined()
  })
})

describe('mic restart backoff', () => {
  it('restarts at once after a healthy session and backs off after errors, capped', () => {
    expect(restartDelay(0)).toBeLessThan(300)
    expect(restartDelay(2)).toBeGreaterThan(restartDelay(1))
    expect(restartDelay(50)).toBe(8000)
  })
})
