// Generates src/data/hutten.json: HUTTEN 9-bottle wine rack, following IKEA manual AA-49900-4.
//
// The manual has three pictures: (1) two side frames, each two posts joined by two rods;
// (2) the three ready-made shelves stood on edge and the first frame screwed to their ends;
// (3) the rack turned onto that frame and the second frame screwed on from above. A last panel
// shows the four wooden dowels, which are only for stacking racks.
//
// Sizes: only the outside size (33 × 30 × 34 cm) is IKEA's. Post, rail and rod sections and the
// fitting sizes are estimated from the product photos, so the guide carries a `note` saying so.
//
// Every part is described once, at its spot in the finished upright rack (`U` coordinates:
// x across, y up, z front). The rack is built lying down, so each stage has a body transform
// (`BACK`, `SIDE`, ...) and a part's world pose is that transform × its upright spot. Move a
// part by changing its upright spot, not by hard-coding world coordinates.
// `node scripts/gen-hutten.mjs --mini=N` (N = 1, 2, 3) writes src/data/hutten-mini-N.json instead:
// a test cut with one shelf and short posts, standing for the full rack's bottom, middle or top
// shelf. It is not an IKEA product; the flow is the same, with fewer parts.
import { writeFileSync } from 'node:fs'
import { Euler, Quaternion, Vector3 } from 'three'

// ---- sizes (mm) ----
const MINI_N = Number(process.argv.find((a) => a.startsWith('--mini='))?.split('=')[1] ?? 0)
if (process.argv.some((a) => a.startsWith('--mini')) && ![1, 2, 3].includes(MINI_N)) throw new Error('use --mini=1, --mini=2 or --mini=3')
const MINI = MINI_N > 0
const MINI_SHELF = ['bottom', 'middle', 'top'][MINI_N - 1]
const pick = (full, mini) => (MINI ? mini : full)
const W = 330, D = 300 // outside size, from ikea.com
const H = pick(340, 120) // the mini cut is one shelf high
const POST = 28 // square post
const RAIL = { h: 30, t: 16 } // shelf rail section: tall × thick
const ROD = 16 // rod diameter
const SCREW = { d: 7, len: 50 }
const DOWEL = { d: 8, len: 32 }

const postX = W / 2 - POST / 2 // 151: post centres
const postZ = D / 2 - POST / 2 // 136
const railZ = D / 2 - RAIL.t / 2 // 142: rails sit flush with the posts' outer faces
const railLen = W - 2 * POST // 274: between the posts
const shelfRodLen = 2 * railZ - RAIL.t // 268: between a shelf's two rails
const sideRodLen = D - 2 * POST // 244: between a side frame's two posts
const LEVELS = pick([45, 160, 275], [60]) // shelf heights (rail centres)
const ROD_X = [-118, -40, 40, 118] // four rods per shelf, three bottles between them
const SIDE_ROD_Y = [25, H - 25] // one rod near each end of a side frame
const SCREW_Y = pick([LEVELS[0], LEVELS[2]], LEVELS) // screws hold the bottom and top shelves; the middle one has pegs

// ---- poses ----
const DEG = Math.PI / 180
const quat = (x, y, z) => new Quaternion().setFromEuler(new Euler(x * DEG, y * DEG, z * DEG))
const round = (v) => Math.round(v * 1e4) / 1e4 + 0 // + 0: no "-0" in the JSON
const ALONG_Z = quat(90, 0, 0) // a cylinder's axis is its local y: lay it front to back
const ALONG_X = quat(0, 0, 90) // ... or left to right (screws go in through the side of a post)

/** A body transform: where the upright rack's coordinates end up in the world. */
const body = (q, t) => ({ q, t: new Vector3(...t) })
const Q_SIDE = quat(0, 0, -90) // right-hand side down, top of the rack toward +x
const Q_BACK = quat(-90, 0, 0).multiply(quat(0, 0, -90)) // back down, right-hand side toward +z

const GAP = 60 // how far frame A stands off the shelf ends before it is pushed on
const A_Z = W / 2 + GAP + D / 2 // 375: where frame A is built, in front of the rack
const B_Z = -440 // where frame B is built, behind it and clear of the rack tipping over
const LIFT = 60 // clearance when frame B is carried over the shelves

const FLAT_A = body(Q_SIDE, [-H / 2, W / 2, A_Z]) // frame A flat on the floor, outer face down
const FLAT_B = body(Q_SIDE, [-H / 2, -(W / 2 - POST), B_Z]) // frame B flat, outer face up
const BACK = body(Q_BACK, [-H / 2, D / 2, 0]) // rack on its back
const SIDE = body(Q_SIDE, [-H / 2, W / 2, 0]) // rack on its right-hand side (on frame A)
const UP = body(new Quaternion(), [0, 0, 0]) // finished

/** World pose of a part whose upright spot is `at` (and upright orientation `local`). */
function place(b, at, local = new Quaternion(), shift = [0, 0, 0]) {
  const p = new Vector3(...at).applyQuaternion(b.q).add(b.t).add(new Vector3(...shift))
  const e = new Euler().setFromQuaternion(b.q.clone().multiply(local), 'XYZ')
  return { pos: p.toArray().map(round), rot: [e.x, e.y, e.z].map((r) => round(r / DEG)) }
}

const PARTS = {
  post: { name: 'Post', letter: 'A', shape: 'box', size: [POST, H, POST], color: '#fbfaf6' },
  siderod: { name: 'Loose rod', letter: 'B', shape: 'cylinder', size: [ROD, sideRodLen, ROD], color: '#fbfaf6' },
  shelf: { name: 'Shelf (ready-made)', letter: 'C', shape: 'box', size: [railLen, RAIL.h, D], color: '#fbfaf6' },
  rail: { name: 'Shelf rail', shape: 'box', size: [railLen, RAIL.h, RAIL.t], color: '#fbfaf6' },
  shelfrod: { name: 'Shelf rod', shape: 'cylinder', size: [ROD, shelfRodLen, ROD], color: '#fbfaf6' },
  screw: { name: 'Screw', letter: 'D', shape: 'screw', size: [SCREW.d, SCREW.len, SCREW.d], color: '#9a9fa5', hardware: true },
  key: { name: 'Allen key', shape: 'box', size: [60, 5, 25], color: '#9a9fa5' },
  ...(MINI ? {} : { dowel: { name: 'Wooden dowel', letter: 'E', shape: 'cylinder', size: [DOWEL.d, DOWEL.len, DOWEL.d], color: '#dcc093', hardware: true } }),

}

// ---- the pieces, at their upright spots ----
// Parts go by letter, not IKEA's six-digit numbers: our paper-prototype testers could not use the
// numbers. `parts.*.letter` is the source; the same letter is drawn on the part while its step is about it.
const piece = (id, part, at, local) => ({ id, part, at, local })
const frame = (side, x) => ({
  fixed: piece(`post-${side}${x > 0 ? 'b' : 'f'}`, 'post', [x, H / 2, x > 0 ? -postZ : postZ]),
  loose: piece(`post-${side}${x > 0 ? 'f' : 'b'}`, 'post', [x, H / 2, x > 0 ? postZ : -postZ]),
  rods: SIDE_ROD_Y.map((y, i) => piece(`siderod-${side}${i + 1}`, 'siderod', [x, y, 0], ALONG_Z)),
})
const A = frame('r', postX) // right-hand side frame: goes on first
const B = frame('l', -postX) // left-hand side frame: goes on last
const frameIds = (f) => [f.fixed, f.loose, ...f.rods].map((p) => p.id)

const shelves = LEVELS.map((y, i) => [
  piece(`shelf${i + 1}-back`, 'rail', [0, y, -railZ]),
  piece(`shelf${i + 1}-front`, 'rail', [0, y, railZ]),
  ...ROD_X.map((x, j) => piece(`shelf${i + 1}-rod${j + 1}`, 'shelfrod', [x, y, 0], ALONG_Z)),
])
const shelfIds = shelves.flat().map((p) => p.id)

const screwsFor = (side, x) =>
  SCREW_Y.flatMap((y, i) => [-railZ, railZ].map((z, j) => piece(`screw-${side}${2 * i + j + 1}`, 'screw', [x, y, z], ALONG_X)))
const screwsA = screwsFor('r', W / 2 - SCREW.len / 2)
const screwsB = screwsFor('l', -(W / 2 - SCREW.len / 2))
const dowels = MINI ? [] : [-1, 1].flatMap((sx) => [-1, 1].map((sz, j) => piece(`dowel${sx + 2 + j}`, 'dowel', [sx * postX, H, sz * postZ])))

// ---- marker symbols (mini only) ----
// The study draws a symbol on each real piece so the rack only goes together one way: every corner
// of the rack has a symbol, and each post, rod end and rail end carries its corner's symbol. A post
// carries its symbol on the face opposite its rod holes (the rack's front or back), 30 mm above the
// shelf (clear of the part's letter tag),
// so it shows while the frame lies flat and on the finished rack.
const CORNER = { 'r+': 'circle', 'r-': 'triangle', 'l+': 'square', 'l-': 'cross' } // side, front (+z) or back (-z)
const SYMBOL_WORD = { circle: 'circle', triangle: 'triangle', square: 'square', cross: 'cross' }
const corner = (side, z) => CORNER[side + (z > 0 ? '+' : '-')]
const MARKS = {}
if (MINI) {
  for (const [side, f] of [['r', A], ['l', B]]) {
    for (const post of [f.fixed, f.loose]) {
      const sz = Math.sign(post.at[2])
      MARKS[post.id] = [{ symbol: corner(side, sz), at: [0, LEVELS[0] - H / 2 + 30, (sz * POST) / 2], face: sz > 0 ? '+z' : '-z', size: 10 }]
    }
    // Rods lie front to back (local +y is the front end); local -z faces up on the finished rack.
    for (const rod of f.rods) {
      MARKS[rod.id] = [1, -1].map((end) => ({ symbol: corner(side, end), at: [0, end * (sideRodLen / 2 - 18), -ROD / 2], face: '-z', size: 6.5 }))
    }
  }
  // Rail marks go on the outside face, near each end.
  for (const rail of shelves[0].filter((p) => p.part === 'rail')) {
    const z = rail.at[2]
    MARKS[rail.id] = [1, -1].map((sx) => ({
      symbol: corner(sx > 0 ? 'r' : 'l', z),
      at: [sx * (railLen / 2 - 18), 0, (Math.sign(z) * RAIL.t) / 2],
      face: z > 0 ? '+z' : '-z',
      size: 10,
    }))
  }
}
const symbolsOf = (side) => [corner(side, 1), corner(side, -1)].map((k) => SYMBOL_WORD[k]).join(' and ')
const MARK_FAQ = {
  keywords: ['symbol', 'symbols', 'mark', 'marks', 'drawing', 'drawn', 'circle', 'triangle', 'square', 'cross', 'match'],
  answer: `Every post, rod end and shelf rail end has a symbol drawn on it. Pieces with the same symbol go together: ${symbolsOf('r')} are one side frame, ${symbolsOf('l')} the other. On a post the symbol is on the face opposite its rod holes.`,
}

// ---- drilled holes ----
// Posts: two rod holes on the inner face (toward the other post of the frame), one small hole per
// shelf on the outer face (screws, or the middle shelf's pegs), and a dowel hole in the top of the
// full rack's posts. Rails: a pilot hole in each end, where the screw goes in.
const HOLES = {}
for (const [side, f] of [['r', A], ['l', B]]) {
  const sx = side === 'r' ? 1 : -1
  for (const post of [f.fixed, f.loose]) {
    const sz = Math.sign(post.at[2])
    HOLES[post.id] = [
      ...SIDE_ROD_Y.map((y) => ({ at: [0, y - H / 2, (-sz * POST) / 2], face: sz > 0 ? '-z' : '+z', d: ROD })),
      ...LEVELS.map((y) => ({ at: [(sx * POST) / 2, y - H / 2, 0], face: sx > 0 ? '+x' : '-x', d: SCREW.d + 1 })),
      ...(MINI ? [] : [{ at: [0, H / 2, 0], face: '+y', d: DOWEL.d }]),
    ]
  }
}
for (const p of shelves.flat().filter((p) => p.part === 'rail')) {
  HOLES[p.id] = [1, -1].map((sx) => ({ at: [(sx * railLen) / 2, 0, 0], face: sx > 0 ? '+x' : '-x', d: SCREW.d - 1 }))
}

const instances = []
const enter = (p, b, step, shift) => {
  // A shelf is one part (C) made of six pieces: tag it once, on its front rail.
  const label = PARTS[p.part].letter ?? (/^shelf\d-front$/.test(p.id) ? PARTS.shelf.letter : undefined)
  instances.push({ id: p.id, part: p.part, ...(label ? { label } : {}), ...(MARKS[p.id] ? { marks: MARKS[p.id] } : {}), ...(HOLES[p.id] ? { holes: HOLES[p.id] } : {}), initial: place(b, p.at, p.local, shift), enterStep: step })
}
const moveTo = (p, b, start, end, extra = {}) => ({ instance: p.id, to: place(b, p.at, p.local), start, end, ...extra })

// ---- steps ----

/**
 * A side frame takes two steps, one new piece at a time (testers found three new things at once confusing):
 * first the two rods go into a post that stays put, then the second post goes onto the rods.
 */
function frameSteps(f, flat, step, away) {
  enter(f.fixed, flat, step)
  // The rods start lying on the floor, pulled out of the holes.
  for (const r of f.rods) enter(r, flat, step, [0, ROD / 2 - POST / 2, away * 80])
  // The second post only comes in on the next step, waiting further out.
  enter(f.loose, flat, step + 1, [0, 0, away * 160])
  // Arrows float above the parts, along the push.
  const z = flat.t.z
  const arrows = [{ from: [0, 90, z + away * 190], to: [0, 90, z + away * 110] }]
  return [
    { moves: f.rods.map((r) => moveTo(r, flat, 0, 0.8)), arrows },
    { moves: [moveTo(f.loose, flat, 0, 0.85)], arrows },
  ]
}

const [stepA1, stepA2] = frameSteps(A, FLAT_A, 0, 1)
const [stepB1, stepB2] = frameSteps(B, FLAT_B, 2, -1)

// Then one shelf per step, each lowered into place, and the first frame stood against their ends.
const SHELF_DROP = 260 // a shelf starts this far above its spot and is lowered in
const SHELF0 = 4 // step index of the first shelf
shelves.forEach((pieces, i) => {
  for (const p of pieces) enter(p, BACK, SHELF0 + i, [0, SHELF_DROP, 0])
})
const FRAME_ON = SHELF0 + LEVELS.length // the first frame goes against the shelf ends
const START_OUT = 115 // screws start this far out from where they end up
for (const p of screwsA) enter(p, BACK, FRAME_ON + 1, [0, 0, START_OUT])
for (const p of screwsB) enter(p, SIDE, FRAME_ON + 4, [0, START_OUT, 0])
for (const p of dowels) enter(p, UP, FRAME_ON + 6, [0, 120, 0])

const built4 = [...frameIds(A), ...shelfIds, ...screwsA.map((p) => p.id)]
const built7 = [...built4, ...frameIds(B), ...screwsB.map((p) => p.id)]
const turning = (list, i) => list.map((p, k) => moveTo(p, i, 0.1 * k, 0.1 * k + 0.6, { spin: 5 }))
const FRONT_RIGHT = { position: [900, 800, 1100], target: [0, 100, 0] } // viewing direction only; framing.ts does the rest

const HOW_TIGHT = {
  keywords: ['how tight', 'tight', 'strip', 'force', 'crack', 'split'],
  answer: 'Stop when the screw head is flush with the wood and the joint has no gap. It is solid wood, so forcing it further can split it.',
}
const WHICH_SCREW = {
  keywords: ['which screw', 'screw', 'screws', 'bolt', 'hardware', 'how many'],
  answer: pick(
    'There is one kind of screw, part D (number 100211 in the manual). There are 8 in the bag: 4 for this side frame and 4 for the other.',
    'There is one kind of screw, part D. There are 4 in the bag: 2 for this side frame and 2 for the other.',
  ),
}
// Steps before the first screw: interview task 2 has people stuck on step 2 asking which screws to use.
const NO_SCREWS = {
  keywords: ['which screw', 'screw', 'screws', 'bolt', 'bolts', 'hardware'],
  answer: `No screws in this step. The screws (D) first come in at step ${SHELF0 + LEVELS.length + 2}, to fix the first frame to the shelves.`,
}
const TOOL = {
  keywords: ['tool', 'allen', 'hex', 'key', 'screwdriver', 'drill'],
  answer: 'Use the Allen key from the bag. Nothing else is needed.',
}

const data = {
  product: {
    id: pick('hutten', `hutten-mini-${MINI_N}`),
    name: pick('HUTTEN wine rack, 9 bottles', `HUTTEN mini ${MINI_N} of 3, ${MINI_SHELF} shelf (test)`),
    dims: `${W} × ${D} × ${H} mm`,
    category: 'Storage',
    manual: {
      id: 'AA-49900-4',
      url: 'https://www.ikea.com/ca/en/assembly_instructions/hutten-9-bottle-wine-rack-solid-wood__AA-49900-4-2.pdf',
    },
    note: pick(
      'This guide follows IKEA manual AA-49900-4. Part sizes are estimates, and the middle shelf’s pegs and the Allen key are not drawn.',
      `Test version ${MINI_N} of 3, not an IKEA product: the full rack's ${MINI_SHELF} shelf as its own one-shelf HUTTEN, built the way manual AA-49900-4 builds the full rack. Part sizes are estimates, and the Allen key is not drawn.`,
    ),
  },
  parts: PARTS,
  instances,
  steps: [
    {
      id: 'frame-a',
      title: 'Rods into a post',
      instruction: 'Push two rods (B) into the big holes of one post (A).',
      durationSec: 4,
      camera: FRONT_RIGHT,
      moves: stepA1.moves,
      active: [A.fixed.id, ...A.rods.map((r) => r.id)],
      arrows: stepA1.arrows,
      tray: [{ part: 'post', count: 1 }, { part: 'siderod', count: 2 }],
      warning: pick('The row of three small holes stays free: the rods go in the two big holes.', 'Match the symbols: each rod end goes into the post with the same symbol.'),
      checklist: ['Both rods are pushed fully into the post'],
      faq: [
        ...(MINI ? [MARK_FAQ] : []),
        NO_SCREWS,
        { keywords: ['which rod', 'rod', 'rods', 'how many'], answer: pick('Use the two loose rods from the box. The other rods are already fixed in the three shelves.', 'Use the two loose rods from the box. The other rods are already fixed in the shelf.') },
        { keywords: ['which hole', 'hole', 'holes', 'where'], answer: pick('The rods go into the two big holes on the side of the post, one near each end. The row of three small holes is for the screws and stays free.', 'The rods go into the two big holes on the side of the post, one near each end. The small hole between them is for the screw and stays free.') },
        { keywords: ['loose', 'falls out', 'glue', 'stay'], answer: 'The rods only push in; there is no glue. The screws in the later steps hold the frame together.' },
        { keywords: ['tight', 'stuck', 'hard', 'hammer'], answer: 'Push and twist the rod by hand. If it is stiff, press the post down onto it against the floor. Do not hammer the wood directly.' },
      ],
    },
    {
      id: 'frame-a-post',
      title: 'Add the second post',
      instruction: 'Push a second post (A) onto the other ends of the rods.',
      durationSec: 4,
      camera: FRONT_RIGHT,
      moves: stepA2.moves,
      active: frameIds(A),
      arrows: stepA2.arrows,
      tray: [{ part: 'post', count: 1 }],
      warning: pick('Keep the row of three small holes on the same side of both posts.', 'Each rod end goes into the post with the same symbol.'),
      checklist: pick(['The three small holes are on the same side of both posts'], ['Each rod end is in the post with the same symbol']),
      faq: [
        ...(MINI ? [MARK_FAQ] : []),
        NO_SCREWS,
        { keywords: ['which way', 'which side', 'face', 'facing', 'orientation'], answer: pick('Turn the post so its row of three small holes is on the same side as the first post’s. That side faces out when the frame goes on.', 'Turn the post so its small hole is on the same side as the first post’s. That side faces out when the frame goes on.') },
        { keywords: ['tight', 'stuck', 'hard', 'hammer'], answer: 'Press it on with both hands, a little at each end. Do not hammer the wood directly.' },
      ],
    },
    {
      id: 'frame-b',
      title: 'Start the second frame',
      instruction: 'The first frame is done. Lay a new post (A) with its three small holes facing up, then push the last two rods (B) into its big holes.',
      durationSec: 4,
      camera: FRONT_RIGHT,
      moves: stepB1.moves,
      active: [B.fixed.id, ...B.rods.map((r) => r.id)],
      context: frameIds(A), // the finished first frame stays in view, so this is clearly the second one
      arrows: stepB1.arrows,
      tray: [{ part: 'post', count: 1 }, { part: 'siderod', count: 2 }],
      warning: pick('Small holes face UP on this frame. Face them down and the screws won’t reach the shelves later.', 'Match the symbols: each rod end goes into the post with the same symbol.'),
      checklist: pick(['The three small holes face up', 'Both rods are pushed fully into the post'], ['Both rods are pushed fully into the post']),
      faq: [
        ...(MINI ? [MARK_FAQ] : []),
        NO_SCREWS,
        { keywords: ['same', 'different', 'left', 'right', 'which frame'], answer: pick('The two side frames are identical. It does not matter which one goes on first.', `They look the same, but the symbols differ: one frame is ${symbolsOf('r')}, the other ${symbolsOf('l')}.`) },
        { keywords: ['which hole', 'hole', 'holes', 'where'], answer: 'The rods go into the two big holes on the side of the post, one near each end.' },
        { keywords: ['which way', 'up', 'down', 'upside', 'flip', 'face', 'facing', 'orientation', 'wrong way'], answer: 'Lay the post so its row of three small holes faces up, toward you. If they face the floor, take the rods out, turn the post over and push them back in.' },
      ],
    },
    {
      id: 'frame-b-post',
      title: 'Finish the second frame',
      instruction: 'Push the last post (A) onto the rods.',
      durationSec: 4,
      camera: FRONT_RIGHT,
      moves: stepB2.moves,
      active: frameIds(B),
      context: frameIds(A), // the finished first frame stays in view, so this is clearly the second one
      arrows: stepB2.arrows,
      tray: [{ part: 'post', count: 1 }],
      warning: pick('Keep the row of three small holes on the same side of both posts.', 'Each rod end goes into the post with the same symbol.'),
      checklist: [pick('You have two matching side frames', 'Each rod end is in the post with the same symbol')],
      faq: [
        ...(MINI ? [MARK_FAQ] : []),
        NO_SCREWS,
        { keywords: ['which way', 'which side', 'face', 'facing', 'up', 'down'], answer: pick('Same as the first frame: the row of three small holes on the same side of both posts.', 'Same as the first frame: the small holes on the same side of both posts.') },
      ],
    },
    ...shelves.map((pieces, i) => {
      const middle = !MINI && i === 1
      const first = i === 0
      const last = i === LEVELS.length - 1
      return {
        id: `shelf-${i + 1}`,
        title: MINI ? 'Stand the shelf on edge' : first ? 'Stand a shelf on edge' : middle ? 'Add the middle shelf' : 'Add the last shelf',
        instruction: MINI
          ? 'Stand the shelf (C) on its edge, rods upright.'
          : first
            ? 'Stand one plain shelf (C) on its edge, rods upright.'
            : middle
              ? 'Stand the shelf with wooden pegs (C) next to it.'
              : 'Stand the last shelf (C) next to the middle one.',
        durationSec: 4,
        camera: { position: [1100, 750, 900], target: [0, 100, 0] },
        moves: pieces.map((p) => moveTo(p, BACK, 0, 0.85)),
        active: pieces.map((p) => p.id),
        tray: [{ part: 'shelf', count: 1 }],
        ...(middle ? { warning: 'The shelf with wooden pegs goes in the middle.' } : {}),
        checklist: middle ? ['The pegged shelf is in the middle'] : [],
        faq: [
          NO_SCREWS,
          ...(MINI ? [] : [{ keywords: ['which shelf', 'middle', 'peg', 'pegs', 'order'], answer: 'One shelf has a wooden peg sticking out of each end of its rails. That one goes in the middle. The other two are the same and go on the outside.' }]),
          { keywords: ['fall', 'falls', 'tip', 'hold', 'stand'], answer: 'A shelf will not stand on edge by itself for long. Lean the shelves together or hold them; the frame and the first screws fix them.' },
          ...(last && !MINI ? [{ keywords: ['gap', 'space', 'how far', 'apart'], answer: 'Leave about a hand’s width between the shelves. The frame in the next step sets the exact spacing.' }] : []),
        ],
      }
    }),
    {
      id: 'shelves-on-edge',
      title: 'Stand the frame against them',
      instruction: pick('Stand the first frame up and push it against the shelf ends, small holes facing out.', `Stand the ${symbolsOf('r')} frame up and push it against the shelf end marked ${symbolsOf('r')}, small holes facing out.`),
      durationSec: 5.5,
      camera: { position: [1100, 750, 900], target: [0, 100, 0] },
      moves: [
        // Stand the frame up on its long edge, then push it onto the shelf ends.
        { kind: 'rigid', group: frameIds(A), pivot: [0, 0, W / 2 + GAP], rotate: [-90, 0, 0], start: 0, end: 0.55 },
        { kind: 'rigid', group: frameIds(A), translate: [0, 0, -GAP], start: 0.65, end: 1 },
      ],
      active: [...shelfIds, ...frameIds(A)],
      arrows: [{ from: [0, D + 110, W / 2 + GAP + 20], to: [0, D + 110, W / 2 + 10] }],
      arrowsAt: 0.6, // "push it on": shown once the frame is standing
      tray: [],
      ...(MINI ? {} : { warning: 'The middle shelf’s pegs go into the frame’s middle holes.' }),
      checklist: pick(['Its pegs are in the frame’s middle holes', 'The small holes face out'], ['Each post’s symbol matches the rail end it touches', 'The small holes face out']),
      faq: [
        ...(MINI ? [MARK_FAQ] : []),
        NO_SCREWS,
        { keywords: ['which way', 'which side', 'face', 'facing', 'hole', 'holes'], answer: pick('The three holes on each post face out, away from the shelves, so you can put the screws in from outside.', 'The small hole on each post faces out, away from the shelf, so you can put the screw in from outside.') },
        { keywords: ['line up', 'align', 'not fit', 'does not fit', 'gap'], answer: pick('Each rail end meets one hole in a post. Move the outer shelves until their rail ends are behind the top and bottom holes.', 'Each rail end meets the hole in one post. Slide the shelf until both rail ends are behind the holes.') },
      ],
    },
    {
      id: 'screws-a',
      title: 'Screw the frame on',
      instruction: pick('Drive a screw (D) through the top and bottom hole of each post, into the shelf ends. Start all four before tightening any.', 'Drive a screw (D) through the hole in each post, into the shelf ends. Start both before tightening either.'),
      durationSec: 6,
      camera: { position: [1300, 600, 800], target: [0, 100, 0] },
      moves: turning(screwsA, BACK),
      active: [...screwsA.map((p) => p.id), ...frameIds(A)],
      arrows: screwsA.map((p) => {
        const [x, y, z] = place(BACK, p.at).pos
        return { from: [x, y, z + START_OUT + 120], to: [x, y, z + START_OUT + 50] }
      }),
      tray: [{ part: 'screw', count: screwsA.length }, { part: 'key', count: 1 }],
      checklist: [`${screwsA.length} screws are in, heads flush`],
      faq: [
        WHICH_SCREW,
        TOOL,
        HOW_TIGHT,
        pick(
          { keywords: ['which hole', 'hole', 'holes', 'where', 'middle'], answer: 'Use the top and bottom hole on each post: four screws. The middle holes already hold the pegs of the middle shelf.' },
          { keywords: ['which hole', 'hole', 'holes', 'where'], answer: 'Each post has one small hole: two screws in all for this frame.' },
        ),
        { keywords: ['crooked', 'will not go', 'does not catch', 'miss'], answer: 'Take the screw out, line the rail end up with the hole, and start again by hand before using the key.' },
      ],
    },
    {
      id: 'turn-onto-side',
      title: 'Tip it onto the frame',
      instruction: 'Tip the rack over so the screwed frame lies flat on the floor. Hold it by that frame: the other shelf ends are still loose.',
      durationSec: 4.5,
      camera: FRONT_RIGHT,
      // Roll it over the frame's bottom edge and back to the middle; nothing drops below the floor.
      moves: [{ kind: 'rigid', group: built4, pivot: [0, 0, W / 2], rotate: [90, 0, 0], translate: [0, 0, -(W / 2 + D / 2)] }],
      active: [...frameIds(A), ...shelfIds],
      tray: [],
      checklist: ['The screwed frame is flat on the floor'],
      faq: [
        { keywords: ['which way', 'which side', 'direction', 'turn', 'tip'], answer: 'Tip it toward the side frame, so that frame ends up underneath and the open shelf ends are on top.' },
        { keywords: ['wobble', 'loose', 'fall', 'falls'], answer: pick('The free ends are loose until the second frame is on. Keep a hand on the shelves.', 'The free end is loose until the second frame is on. Keep a hand on the shelf.') },
        { keywords: ['why', 'reason'], answer: 'With the open ends on top you can drop the second frame on and drive the screws straight down.' },
      ],
    },
    {
      id: 'frame-b-on',
      title: 'Add the second frame',
      instruction: pick('Lower the second frame onto the shelf ends, small holes facing up.', `Lower the ${symbolsOf('l')} frame onto the shelf ends marked ${symbolsOf('l')}, small holes facing up.`),
      durationSec: 5,
      camera: FRONT_RIGHT,
      // Lift clear, carry it over the shelves, lower it on.
      moves: [
        { kind: 'rigid', group: frameIds(B), translate: [0, W - POST + LIFT, 0], start: 0, end: 0.3 },
        { kind: 'rigid', group: frameIds(B), translate: [0, 0, -B_Z], start: 0.35, end: 0.7 },
        { kind: 'rigid', group: frameIds(B), translate: [0, -LIFT, 0], start: 0.75, end: 1 },
      ],
      active: frameIds(B),
      arrows: [-postZ, postZ].map((z) => ({ from: [0, W + LIFT + 150, z], to: [0, W + LIFT + 80, z] })),
      arrowsAt: 0.7, // "lower it": shown once it is over the shelves
      tray: [],
      checklist: [pick('The middle shelf’s pegs are in the middle holes', 'Each post’s symbol matches the rail end under it')],
      faq: [
        ...(MINI ? [MARK_FAQ] : []),
        { keywords: ['which way', 'which side', 'face', 'facing', 'hole', 'holes'], answer: pick('The three holes on each post face up, away from the shelves.', 'The small hole on each post faces up, away from the shelf.') },
        pick(
          { keywords: ['line up', 'align', 'not fit', 'does not fit', 'gap', 'peg', 'pegs'], answer: 'Start with the pegs of the middle shelf in the middle holes, then nudge the outer shelves until their rail ends are under the outer holes.' },
          { keywords: ['line up', 'align', 'not fit', 'does not fit', 'gap'], answer: 'Nudge the shelf until both rail ends are under the holes in the posts.' },
        ),
        { keywords: ['same', 'different', 'which frame'], answer: 'It is the second frame you built in step 2. The two frames are identical.' },
      ],
    },
    {
      id: 'screws-b',
      title: 'Screw it on',
      instruction: pick('Drive the last four screws (D) down into the shelf ends.', 'Drive the last two screws (D) down into the shelf ends.'),
      durationSec: 6,
      camera: { position: [900, 1100, 900], target: [0, 100, 0] },
      moves: turning(screwsB, SIDE),
      active: [...screwsB.map((p) => p.id), ...frameIds(B)],
      arrows: screwsB.map((p) => {
        const [x, y, z] = place(SIDE, p.at).pos
        return { from: [x, y + START_OUT + 120, z], to: [x, y + START_OUT + 50, z] }
      }),
      tray: [{ part: 'screw', count: screwsB.length }, { part: 'key', count: 1 }],
      checklist: [`All ${screwsA.length + screwsB.length} screws are in, heads flush`],
      faq: [
        WHICH_SCREW,
        TOOL,
        HOW_TIGHT,
        pick(
          { keywords: ['which hole', 'hole', 'holes', 'where', 'middle'], answer: 'The top and bottom hole on each post, as on the first frame. The middle holes hold the pegs.' },
          { keywords: ['which hole', 'hole', 'holes', 'where'], answer: 'The one small hole on each post, as on the first frame.' },
        ),
        ...(MINI ? [] : [{ keywords: ['left over', 'spare', 'extra', 'dowel', 'dowels'], answer: 'The 4 wooden dowels (E) are left over on purpose. They are only for stacking a second rack on top.' }]),
      ],
    },
    {
      id: 'stand-up',
      title: 'Stand it up',
      instruction: pick('Stand the rack on its four posts. Three bottles lie on each shelf, between the rods.', 'Stand the rack on its four posts. Three bottles lie on the shelf, between the rods.'),
      durationSec: 4.5,
      camera: FRONT_RIGHT,
      moves: [{ kind: 'rigid', group: built7, pivot: [-H / 2, 0, 0], rotate: [0, 0, 90], translate: [H / 2 + W / 2, 0, 0] }],
      active: [...frameIds(A), ...frameIds(B), ...shelfIds],
      tray: [],
      checklist: ['It stands on all four posts without rocking'],
      faq: pick(
        [
          { keywords: ['wobble', 'rock', 'uneven'], answer: 'Loosen the eight screws a little, press the rack down on a flat floor so all four posts touch, then tighten them again.' },
          { keywords: ['which way up', 'upside down', 'top', 'bottom'], answer: 'It is the same both ways up. Stand it on the ends of the four posts.' },
          { keywords: ['how many', 'bottle', 'bottles', 'where'], answer: 'Nine bottles: three on each shelf, each lying between two rods.' },
          { keywords: ['left over', 'spare', 'extra', 'dowel', 'dowels'], answer: 'The 4 wooden dowels (E) are only for stacking a second rack on top. The next step shows where they go.' },
          { keywords: ['done', 'finished'], answer: 'The rack is built. The next step is only for stacking another HUTTEN on top.' },
        ],
        [
          { keywords: ['wobble', 'rock', 'uneven'], answer: 'Loosen the four screws a little, press the rack down on a flat floor so all four posts touch, then tighten them again.' },
          { keywords: ['which way up', 'upside down', 'top', 'bottom'], answer: 'It is the same both ways up. Stand it on the ends of the four posts.' },
          { keywords: ['how many', 'bottle', 'bottles', 'where'], answer: 'Three bottles, each lying between two rods.' },
          { keywords: ['done', 'finished'], answer: 'That was the last step. The rack is built.' },
        ],
      ),
    },
    ...(MINI ? [] : [{
      id: 'stacking',
      title: 'Stacking? Add the dowels',
      instruction: 'Only if you are stacking racks: push a dowel (E) into the top of each post. If not, you are done.',
      durationSec: 4.5,
      camera: FRONT_RIGHT,
      moves: dowels.map((p, k) => moveTo(p, UP, 0.12 * k, 0.12 * k + 0.6)),
      // The posts too, so the whole rack stays in view, not just its top.
      active: [...dowels.map((p) => p.id), A.fixed.id, A.loose.id, B.fixed.id, B.loose.id],
      arrows: dowels.map((p) => ({ from: [p.at[0], H + 260, p.at[2]], to: [p.at[0], H + 200, p.at[2]] })),
      tray: [{ part: 'dowel', count: 4 }],
      warning: 'Never stack more than three racks.',
      checklist: [],
      faq: [
        { keywords: ['how many', 'how high', 'stack', 'stacking', 'maximum', 'most'], answer: 'Three racks at most, one on top of another. The manual crosses out a stack of four.' },
        { keywords: ['dowel', 'dowels', 'where', 'which hole', 'hole'], answer: 'One dowel in the hole in the top of each post. The posts of the rack above sit down onto them.' },
        { keywords: ['need', 'have to', 'skip', 'optional', 'alone', 'one rack'], answer: 'The dowels are only for stacking. A single rack does not need them.' },
        { keywords: ['done', 'finished'], answer: 'That was the last step. Your HUTTEN is done.' },
      ],
    }]),
  ],
}

const out = pick('hutten.json', `hutten-mini-${MINI_N}.json`)
writeFileSync(new URL(`../src/data/${out}`, import.meta.url), JSON.stringify(data, null, 2) + '\n')
console.log(`wrote src/data/${out}`)
