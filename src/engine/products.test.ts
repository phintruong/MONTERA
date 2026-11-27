import { describe, expect, it } from 'vitest'
import { Quaternion, Vector3 } from 'three'
import { generated, productIds, products } from '../data/products'
import { parseAssembly } from '../data/schema'
import { explode, frameAt, spreadDistance } from './pose'
import { arrowHits, collisions, unsupported } from './collide'
import { answerFromFaq } from '../ask/faq'

const all = productIds.map((id) => [id, parseAssembly(products[id])] as const)
// The LACK guides carry step times from the IKEA ASM dataset; HUTTEN has no recorded builds.
const lackGuides = all.filter(([id]) => id.startsWith('lack'))
const shelfTables = lackGuides.filter(([id]) => id !== 'lack')

describe.each(all)('%s', (_, a) => {
  it('end of one step equals start of the next', () => {
    for (let s = 0; s < a.steps.length - 1; s++) {
      const end = frameAt(a, s, 1)
      const start = frameAt(a, s + 1, 0)
      for (const [id, pl] of end) {
        expect(start.get(id)!.p.distanceTo(pl.p)).toBeLessThan(1e-6)
        expect(start.get(id)!.q.angleTo(pl.q)).toBeLessThan(1e-6)
      }
    }
  })

  it('nothing sinks into the floor', () => {
    for (let s = 0; s < a.steps.length; s++) {
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        for (const [id, pl] of frameAt(a, s, t)) {
          if (id !== 'cardboard') expect(pl.p.y, `${a.steps[s].id} t=${t} ${id}`).toBeGreaterThan(-1)
        }
      }
    }
  })

})

describe.each(lackGuides)('%s', (_, a) => {
  it('credits its real-world timing source', () => {
    expect(a.sources[0].license).toBe('CC BY-NC 4.0')
    expect(a.steps.some((s) => s.typical)).toBe(true)
  })
})

describe('hutten', () => {
  const a = all.find(([id]) => id === 'hutten')![1]
  const end = frameAt(a, a.steps.length - 1, 1)
  const stood = frameAt(a, a.steps.findIndex((s) => s.id === 'stand-up'), 1)

  it('ends standing on four upright posts, 330 x 300 mm apart on the outside', () => {
    const posts = a.instances.filter((i) => i.part === 'post').map((i) => stood.get(i.id)!)
    expect(posts).toHaveLength(4)
    for (const pl of posts) {
      expect(pl.q.angleTo(new Quaternion())).toBeLessThan(1e-6)
      expect(pl.p.y).toBeCloseTo(170, 3) // 340 mm posts on the floor
      expect(Math.abs(pl.p.x)).toBeCloseTo(151, 3)
      expect(Math.abs(pl.p.z)).toBeCloseTo(136, 3)
    }
  })

  it('has three level shelves of two rails and four rods, between the posts', () => {
    const heights = new Map<number, string[]>()
    for (const i of a.instances.filter((i) => i.part === 'rail' || i.part === 'shelfrod')) {
      const pl = stood.get(i.id)!
      const y = Math.round(pl.p.y)
      heights.set(y, [...(heights.get(y) ?? []), i.part])
      expect(Math.abs(pl.p.x), i.id).toBeLessThan(137)
      // Rails run across, rods front to back.
      const along = new Vector3(i.part === 'rail' ? 1 : 0, i.part === 'rail' ? 0 : 1, 0).applyQuaternion(pl.q)
      expect(Math.abs(i.part === 'rail' ? along.x : along.z), i.id).toBeCloseTo(1, 5)
    }
    expect([...heights.keys()].sort((x, y) => x - y)).toEqual([45, 160, 275])
    for (const parts of heights.values()) expect(parts.sort()).toEqual(['rail', 'rail', 'shelfrod', 'shelfrod', 'shelfrod', 'shelfrod'])
  })

  it('uses the manual’s fittings: 8 screws through the posts into the outer shelves, 4 dowels on top', () => {
    const screws = a.instances.filter((i) => i.part === 'screw').map((i) => stood.get(i.id)!)
    expect(screws).toHaveLength(8)
    for (const pl of screws) {
      expect(Math.abs(new Vector3(0, 1, 0).applyQuaternion(pl.q).x)).toBeCloseTo(1, 5) // driven in from the side
      expect([45, 275]).toContain(Math.round(pl.p.y)) // not the middle shelf: that one has pegs
      expect(Math.abs(pl.p.x) + 25).toBeCloseTo(165, 3) // head flush with the post's outer face
    }
    const dowels = a.instances.filter((i) => i.part === 'dowel').map((i) => end.get(i.id)!)
    expect(dowels).toHaveLength(4)
    for (const pl of dowels) expect(pl.p.y).toBeCloseTo(340, 3)
  })

  it('answers which shelf goes in the middle', () => {
    // The middle shelf now has its own step.
    const st = a.steps.find((s) => s.id === 'shelf-2')!
    expect(answerFromFaq(st, 'which shelf goes in the middle')).toMatch(/peg/)
  })
})

describe.each(shelfTables)('%s', (_, a) => {
  const last = a.steps.length - 1
  const end = frameAt(a, last, 1)

  it('ends upright: glossy side up, top 425 mm up, legs on the floor', () => {
    expect(new Vector3(0, 1, 0).applyQuaternion(end.get('top')!.q).y).toBeCloseTo(1, 5) // local +y is the glossy face
    expect(end.get('top')!.p.y).toBeCloseTo(425, 3)
    for (const leg of ['leg1', 'leg2', 'leg3', 'leg4']) expect(end.get(leg)!.p.y).toBeCloseTo(200, 3) // 400 mm legs standing on the floor
  })

  it('shelf rests on the brackets, between the legs', () => {
    const shelf = end.get('shelf')!.p
    for (const b of ['bracket1', 'bracket2', 'bracket3', 'bracket4']) {
      const br = end.get(b)!.p
      expect(br.y).toBeLessThan(shelf.y)
      expect(Math.abs(br.z)).toBeLessThan(a.parts.top.size[2] / 2)
    }
  })

  it('brackets stay attached through the turns', () => {
    const i = a.steps.findIndex((s) => s.id === 'brackets-b')
    const before = frameAt(a, i, 0)
    const after = frameAt(a, i, 1)
    const gap = (f: typeof before) => f.get('bracket3')!.p.distanceTo(f.get('leg3')!.p)
    expect(gap(after)).toBeCloseTo(gap(before), 3)
  })

  it('warns about long vs short screws', () => {
    const br = a.steps.find((s) => s.id === 'brackets-a')!
    expect(answerFromFaq(br, 'which screw do I use')).toMatch(/108530/)
  })
})

// Generated guides live in public/products/ and are fetched at runtime; check them all here.
const modules = import.meta.glob<unknown>('../../public/products/*.json', { eager: true, import: 'default' })
const files = Object.keys(modules).map((path) => path.split('/').pop()!)
const fromCatalog = (from: string) => generated.filter((c) => c.from === from).map((c) => `${c.id}.json`)

it('one generated file per catalog entry', () => {
  expect(files.sort()).toEqual(generated.map((c) => `${c.id}.json`).sort())
})

/** Lowest point of any part (its box corners) at this moment. */
function lowest(a: ReturnType<typeof parseAssembly>, s: number, t: number) {
  let min = Infinity
  for (const inst of a.instances) {
    const pl = frameAt(a, s, t).get(inst.id)
    if (!pl) continue
    const [w, h, d] = a.parts[inst.part].size
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        for (const sz of [-1, 1]) {
          const y = new Vector3((sx * w) / 2, (sy * h) / 2, (sz * d) / 2).applyQuaternion(pl.q).add(pl.p).y
          min = Math.min(min, y)
        }
  }
  return min
}

describe('simplified flat-pack guides', () => {
  it.each(fromCatalog('flatpack'))('%s keeps continuity, stays above the floor and ends standing', (file: string) => {
    const a = parseAssembly(modules[`../../public/products/${file}`])
    for (let s = 0; s < a.steps.length; s++) {
      for (const t of [0, 0.2, 0.4, 0.5, 0.6, 0.8, 1]) expect(lowest(a, s, t), `${a.steps[s].id} t=${t}`).toBeGreaterThan(-1)
      if (s < a.steps.length - 1) {
        const end = frameAt(a, s, 1)
        const start = frameAt(a, s + 1, 0)
        for (const [id, pl] of end) expect(start.get(id)!.p.distanceTo(pl.p)).toBeLessThan(1e-6)
      }
    }
    // Upright at the end: every built part is unrotated and the whole thing rests on the floor.
    const last = a.steps.length - 1
    const end = frameAt(a, last, 1)
    for (const id of a.steps[last].active) expect(end.get(id)!.q.angleTo(new Quaternion())).toBeLessThan(1e-6)
    expect(lowest(a, last, 1)).toBeCloseTo(0, 3)
  })
})

// The physical check: no two solid parts pass through each other at any moment of any step.
// (IKEA-Manual guides are left out: their real meshes interlock, so bounding boxes overlap by design.)
const T = Array.from({ length: 21 }, (_, i) => i / 20)
const firstCollision = (a: ReturnType<typeof parseAssembly>) => {
  for (let s = 0; s < a.steps.length; s++) {
    for (const t of T) {
      const hit = collisions(a, frameAt(a, s, t))[0]
      if (hit) return `${a.steps[s].id} t=${t}: ${hit.a} goes ${hit.depth} mm into ${hit.b}`
    }
  }
  return null
}
// Nothing hangs in mid-air: at the end of every step everything rests on the floor or on parts
// that do, and parts waiting their turn sit on something too.
const firstFloating = (a: ReturnType<typeof parseAssembly>) => {
  for (let s = 0; s < a.steps.length; s++) {
    const moving = new Set(a.steps[s].moves.flatMap((m) => (m.kind === 'rigid' ? m.group : [m.instance])))
    const atEnd = unsupported(a, frameAt(a, s, 1))
    if (atEnd.length) return `end of ${a.steps[s].id}: ${atEnd.join(', ')} in mid-air`
    const waiting = unsupported(a, frameAt(a, s, 0)).filter((id) => !moving.has(id))
    if (waiting.length) return `start of ${a.steps[s].id}: ${waiting.join(', ')} hovering`
  }
  return null
}
// "Spread out" moves parts apart for a better look, but never into the floor.
const firstSunkBySpread = (a: ReturnType<typeof parseAssembly>) => {
  for (let s = 0; s < a.steps.length; s++) {
    const spread = explode(frameAt(a, s, 1), a.steps[s].active, 1, spreadDistance(a))
    for (const [id, pl] of spread) {
      if (id === 'cardboard') continue
      const [w, h, d] = a.parts[a.instances.find((i) => i.id === id)!.part].size
      for (const c of [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => new Vector3((x * w) / 2, (y * h) / 2, (z * d) / 2))))) {
        const y = c.applyQuaternion(pl.q).add(pl.p).y
        if (y < -1) return `${a.steps[s].id}: ${id} ${Math.round(y)} mm below the floor`
      }
    }
  }
  return null
}
// Arrows point at where a part goes; they never run through a part while they're shown.
const firstArrowThrough = (a: ReturnType<typeof parseAssembly>) => {
  for (let s = 0; s < a.steps.length; s++) {
    for (const t of [0, 0.25, 0.5, 0.75, 0.8, 0.9, 0.95]) {
      if (t < a.steps[s].arrowsAt) continue // not shown yet
      const frame = frameAt(a, s, t)
      for (const ar of a.steps[s].arrows) {
        const hit = arrowHits(a, frame, new Vector3(...ar.from), new Vector3(...ar.to))
        if (hit.length) return `${a.steps[s].id} t=${t}: arrow runs through ${hit.join(', ')}`
      }
    }
  }
  return null
}
const physical = [...all, ...fromCatalog('flatpack').map((f) => [f, parseAssembly(modules[`../../public/products/${f}`])] as const)]
describe('physically plausible', () => {
  it.each(physical)('%s: parts never pass through each other', (_, a) => expect(firstCollision(a)).toBeNull())
  it.each(physical)('%s: nothing floats', (_, a) => expect(firstFloating(a)).toBeNull())
  it.each(physical)('%s: spread out stays above the floor', (_, a) => expect(firstSunkBySpread(a)).toBeNull())
  it.each(physical)('%s: arrows never run through parts', (_, a) => expect(firstArrowThrough(a)).toBeNull())
})

describe('generated guides (IKEA-Manual)', () => {
  it.each(fromCatalog('ikea-manual'))('%s parses, keeps continuity and ends fully assembled', (file: string) => {
    const a = parseAssembly(modules[`../../public/products/${file}`])
    expect(a.product.approxScale).toBe(true)
    for (let s = 0; s < a.steps.length - 1; s++) {
      const end = frameAt(a, s, 1)
      const start = frameAt(a, s + 1, 0)
      for (const [id, pl] of end) expect(start.get(id)!.p.distanceTo(pl.p)).toBeLessThan(1e-6)
    }
    // Every part the manual uses ends at its assembled spot.
    const last = frameAt(a, a.steps.length - 1, 1)
    for (const m of a.steps.flatMap((s) => s.moves)) {
      if (m.kind !== 'rigid') expect(last.get(m.instance)!.p.distanceTo(new Vector3(...m.to.pos))).toBeLessThan(1e-6)
    }
    for (const s of a.steps) expect(s.instruction).toMatch(/Page \d+/)
    expect(a.product.note).toMatch(/fittings/)
  })
})
