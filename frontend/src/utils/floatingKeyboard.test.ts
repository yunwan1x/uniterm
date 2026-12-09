import { describe, it, expect } from 'vitest'
import { toggleModifier, consumeKey, clampKeyboard, KEYBOARD_ROWS, KEYBOARD_SECTIONS, FLOATING_SHORTCUTS, type ModifierState } from './floatingKeyboard'
import { rdpKeyChord } from './rdpKeys'
describe('floating keyboard input', () => {
  it('shows the shifted US symbol on every printable two-legend key', () => {
    const symbols = KEYBOARD_ROWS.flat().flatMap(key => key.shifted ? [`${key.label}${key.shifted}`] : [])
    expect(symbols).toEqual([
      '`~', '1!', '2@', '3#', '4$', '5%', '6^', '7&', '8*', '9(', '0)', '-_', '=+',
      '[{', ']}', '\\|', ';:', '\'"', ',<', '.>', '/?',
    ])
  })
  it('uses the distinct right Shift scancode and consumes it after sending a symbol', () => {
    const result = consumeKey(toggleModifier({}, 'ShiftRight'), 'Digit1')
    expect(rdpKeyChord(result.codes)).toEqual([
      { code: 0x36, down: true }, { code: 0x02, down: true },
      { code: 0x02, down: false }, { code: 0x36, down: false },
    ])
    expect(result.state).toEqual({})
  })
  it('consumes one-shot modifiers once and balances wire key events', () => {
    const state = toggleModifier(toggleModifier({}, 'ControlLeft'), 'ShiftLeft')
    const result = consumeKey(state, 'KeyC')
    expect(result.codes).toEqual(['ControlLeft','ShiftLeft','KeyC'])
    expect(result.state).toEqual({})
    const events = rdpKeyChord(result.codes)
    expect(events.slice(0, 3).map(e=>e.code)).toEqual(events.slice(3).map(e=>e.code).reverse())
  })
  it('locks modifiers locally for repeated chords then explicitly unlocks', () => {
    let state: ModifierState = toggleModifier({}, 'ControlLeft', true)
    for (const key of ['KeyC','KeyV']) { const result = consumeKey(state,key); expect(result.codes).toEqual(['ControlLeft',key]); state=result.state }
    expect(toggleModifier(state,'ControlLeft')).toEqual({})
  })
  it('maps every visible key and shortcut to valid balanced scancodes', () => {
    const codes = KEYBOARD_SECTIONS.flatMap(section => section.rows.flat().map(key => key.code))
    expect(codes).toHaveLength(104)
    expect(new Set(codes).size).toBe(104)
    for (const code of codes) {
      const [down, up] = rdpKeyChord([code])
      expect(down?.down, code).toBe(true)
      expect(up, code).toEqual({ code: down.code, down: false })
    }
    for (const shortcut of FLOATING_SHORTCUTS) expect(rdpKeyChord(shortcut.codes)).toHaveLength(shortcut.codes.length*2)
    for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') expect(codes).toContain(`Key${letter}`)
    expect(codes).toEqual(expect.arrayContaining([
      'PrintScreen', 'ScrollLock', 'Pause', 'Insert', 'ContextMenu', 'ControlRight', 'AltRight', 'MetaRight',
      'NumLock', ...Array.from({ length: 10 }, (_, digit) => `Numpad${digit}`),
      'NumpadDivide', 'NumpadMultiply', 'NumpadSubtract', 'NumpadAdd', 'NumpadDecimal', 'NumpadEnter',
    ]))
  })
  it('clamps drag positions on all edges and when viewport shrinks below panel size', () => {
    expect(clampKeyboard(-50,900,800,600,700,250)).toEqual({x:0,y:350})
    expect(clampKeyboard(900,-5,800,600,700,250)).toEqual({x:100,y:0})
    expect(clampKeyboard(100,100,300,200,650,350)).toEqual({x:0,y:0})
  })
})
