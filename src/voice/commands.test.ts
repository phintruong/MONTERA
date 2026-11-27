import { describe, expect, it } from 'vitest'
import { parseCommand } from './commands'

describe('parseCommand', () => {
  it.each([
    ['Next', 'next'],
    ['next step please', 'next'],
    ['go back', 'back'],
    ['say that again', 'replay'],
    ['done', 'done'],
    ['spread it apart', 'explode'],
    ['wait', 'pause'],
    ['banana', 'unknown'],
  ])('"%s" -> %s', (said, type) => {
    expect(parseCommand(said).type).toBe(type)
  })

  it('treats questions as Ask', () => {
    // Questions need "Hey IKEA", so talk in the room isn't answered.
    expect(parseCommand('Hey IKEA, which screw goes here?')).toEqual({ type: 'ask', text: 'which screw goes here' })
    expect(parseCommand('question is this the top')).toEqual({ type: 'ask', text: 'is this the top' })
  })
})
