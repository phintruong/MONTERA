// Pre-recorded voice for the bundled guides: one ElevenLabs MP3 per unique spoken step text.
//
//   set -a; . ../pivothacks/.env; set +a        # ELEVENLABS_API_KEY (+ optional _VOICE_ID, _MODEL_ID)
//   node scripts/gen-voice.mjs --dry-run        # what it would spend, no API calls
//   node scripts/gen-voice.mjs                  # generate what's missing
//   node scripts/gen-voice.mjs --products=hutten-mini-1,lack
//
// Writes public/voice/<sha1 of text>.mp3 and the manifest src/data/voice.json. Texts that already
// have a clip are skipped, so rerunning costs nothing; the free tier is only 10,000 characters a
// month. The app speaks the same text (src/voice/speech.ts spokenText) and falls back to the
// browser's speechSynthesis for anything without a clip.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1]
const dryRun = args.includes('--dry-run')
// The study cuts first; full HUTTEN and LACK side table while the budget allows. The LACK coffee
// table and TV bench are long (1,600+ characters) and use the browser voice.
const PRODUCTS = (flag('products') ?? 'hutten-mini-1,hutten-mini-2,hutten-mini-3,hutten,lack').split(',')
const MAX_CHARS = Number(flag('max-chars') ?? 3000)

const VOICE = process.env.ELEVENLABS_VOICE_ID || 'EXAVITQu4vr4xnSDxMaL' // calm default voice
const MODEL = process.env.ELEVENLABS_MODEL_ID || 'eleven_flash_v2_5'

/** What the app reads out for a step. Keep in step with spokenText in src/voice/speech.ts. */
const spokenText = (step) => (step.warning ? `${step.instruction} ${step.warning}` : step.instruction).trim()
const sha1 = (text) => createHash('sha1').update(text).digest('hex')

const manifestPath = join(root, 'src/data/voice.json')
const outDir = join(root, 'public/voice')
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { clips: {} }

const texts = new Map() // hash -> text
for (const id of PRODUCTS) {
  const data = JSON.parse(readFileSync(join(root, `src/data/${id}.json`), 'utf8'))
  for (const step of data.steps) texts.set(sha1(spokenText(step)), spokenText(step))
}
const have = (hash) => manifest.clips[hash] && existsSync(join(outDir, manifest.clips[hash].file))
const todo = [...texts].filter(([hash]) => !have(hash))
const chars = todo.reduce((n, [, text]) => n + text.length, 0)

console.log(`${texts.size} unique texts in ${PRODUCTS.join(', ')}; ${texts.size - todo.length} already recorded.`)
console.log(`About to spend ${chars} ElevenLabs characters on ${todo.length} clips (voice ${VOICE}, model ${MODEL}).`)
if (chars > MAX_CHARS) {
  console.error(`That is over --max-chars=${MAX_CHARS}. Pick fewer products or raise the cap.`)
  process.exit(1)
}
if (dryRun || todo.length === 0) process.exit(0)

const key = process.env.ELEVENLABS_API_KEY
if (!key) {
  console.error('ELEVENLABS_API_KEY is not set.')
  process.exit(1)
}

mkdirSync(outDir, { recursive: true })
const save = () => {
  const clips = Object.fromEntries(Object.entries(manifest.clips).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(manifestPath, JSON.stringify({ voice: VOICE, model: MODEL, clips }, null, 2) + '\n')
}
let spent = 0
for (const [hash, text] of todo) {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_64`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: MODEL }),
  })
  if (!res.ok) {
    // The body explains quota or voice errors; it never contains the key.
    console.error(`ElevenLabs ${res.status} for "${text.slice(0, 40)}…": ${(await res.text()).slice(0, 300)}`)
    save()
    process.exit(1)
  }
  const file = `${hash}.mp3`
  writeFileSync(join(outDir, file), Buffer.from(await res.arrayBuffer()))
  manifest.clips[hash] = { file, text }
  spent += text.length
  save() // after every clip, so a failure halfway keeps what was paid for
  console.log(`  ${file}  ${text.length} chars  "${text.slice(0, 50)}…"`)
}
console.log(`Done: spent ${spent} characters.`)
