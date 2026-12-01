export const MODIFIERS = [
  'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight',
  'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight',
] as const
export type Modifier = typeof MODIFIERS[number]
export type ModifierState = Partial<Record<Modifier, 'once' | 'locked'>>
export function toggleModifier(state: ModifierState, key: Modifier, lock = false): ModifierState {
  const next = { ...state }
  if (lock) next[key] = 'locked'
  else if (next[key]) delete next[key]
  else next[key] = 'once'
  return next
}
export function consumeKey(state: ModifierState, code: string) {
  return {
    codes: [...MODIFIERS.filter(key => state[key]), code],
    state: Object.fromEntries(Object.entries(state).filter(([, mode]) => mode === 'locked')) as ModifierState,
  }
}
export function clampKeyboard(x: number, y: number, width: number, height: number, panelWidth: number, panelHeight: number) {
  return { x: Math.max(0, Math.min(x, Math.max(0, width - panelWidth))), y: Math.max(0, Math.min(y, Math.max(0, height - panelHeight))) }
}
type KeyboardKey = {
  label: string
  code: string
  shifted?: string
  name?: string
  column?: number
  columns?: number
  rows?: number
}
const key = (label: string, code: string, options?: Omit<KeyboardKey, 'label' | 'code'>): KeyboardKey => ({ label, code, ...options })
const symbol = (label: string, shifted: string, code: string) => key(label, code, { shifted })
const letters = (value: string) => [...value].map(label => ({ label, code: `Key${label}` }))
const digits = [...'1234567890'].map((label, index) => symbol(label, '!@#$%^&*()'[index], `Digit${label}`))

// Each column in the typing block is one quarter of a standard key width.
export const KEYBOARD_ROWS: KeyboardKey[][] = [
  [key('Esc', 'Escape'), ...Array.from({ length: 12 }, (_, index) => {
    const label = `F${index + 1}`
    return key(label, label, { column: 9 + index * 4 + Math.floor(index / 4) * 2 })
  })],
  [symbol('`', '~', 'Backquote'), ...digits, symbol('-', '_', 'Minus'), symbol('=', '+', 'Equal'), key('⌫', 'Backspace', { columns: 8, name: 'Backspace' })],
  [key('Tab', 'Tab', { columns: 6 }), ...letters('QWERTYUIOP'), symbol('[', '{', 'BracketLeft'), symbol(']', '}', 'BracketRight'), key('\\', 'Backslash', { shifted: '|', columns: 6 })],
  [key('Caps', 'CapsLock', { columns: 7, name: 'Caps Lock' }), ...letters('ASDFGHJKL'), symbol(';', ':', 'Semicolon'), symbol("'", '"', 'Quote'), key('Enter', 'Enter', { columns: 9 })],
  [key('Shift', 'ShiftLeft', { columns: 9, name: 'Left Shift' }), ...letters('ZXCVBNM'), symbol(',', '<', 'Comma'), symbol('.', '>', 'Period'), symbol('/', '?', 'Slash'), key('Shift', 'ShiftRight', { columns: 11, name: 'Right Shift' })],
  [
    key('Ctrl', 'ControlLeft', { columns: 5, name: 'Left Ctrl' }),
    key('Win', 'MetaLeft', { columns: 5, name: 'Left Win' }),
    key('Alt', 'AltLeft', { columns: 5, name: 'Left Alt' }),
    key('Space', 'Space', { columns: 25 }),
    key('Alt', 'AltRight', { columns: 5, name: 'Right Alt' }),
    key('Win', 'MetaRight', { columns: 5, name: 'Right Win' }),
    key('Menu', 'ContextMenu', { columns: 5, name: 'Context Menu' }),
    key('Ctrl', 'ControlRight', { columns: 5, name: 'Right Ctrl' }),
  ],
]

const navigation: KeyboardKey[][] = [
  [key('PrtSc', 'PrintScreen', { name: 'Print Screen' }), key('ScrLk', 'ScrollLock', { name: 'Scroll Lock' }), key('Pause', 'Pause')],
  [key('Ins', 'Insert', { name: 'Insert' }), key('Home', 'Home'), key('PgUp', 'PageUp', { name: 'Page Up' })],
  [key('Del', 'Delete', { name: 'Delete' }), key('End', 'End'), key('PgDn', 'PageDown', { name: 'Page Down' })],
  [],
  [key('↑', 'ArrowUp', { name: 'Arrow Up', column: 2 })],
  [key('←', 'ArrowLeft', { name: 'Arrow Left' }), key('↓', 'ArrowDown', { name: 'Arrow Down' }), key('→', 'ArrowRight', { name: 'Arrow Right' })],
]

const numpadKey = (label: string, code: string, options?: Omit<KeyboardKey, 'label' | 'code'>) =>
  key(label, `Numpad${code}`, { name: `Numpad ${label}`, ...options })
const numpad: KeyboardKey[][] = [
  [],
  [key('Num', 'NumLock', { name: 'Num Lock' }), numpadKey('/', 'Divide'), numpadKey('*', 'Multiply'), numpadKey('-', 'Subtract')],
  [numpadKey('7', '7'), numpadKey('8', '8'), numpadKey('9', '9'), numpadKey('+', 'Add', { rows: 2 })],
  [numpadKey('4', '4'), numpadKey('5', '5'), numpadKey('6', '6')],
  [numpadKey('1', '1'), numpadKey('2', '2'), numpadKey('3', '3'), numpadKey('Enter', 'Enter', { rows: 2 })],
  [numpadKey('0', '0', { columns: 2 }), numpadKey('.', 'Decimal')],
]

export const KEYBOARD_SECTIONS = [
  { name: 'typing', rows: KEYBOARD_ROWS, columns: 60, keyColumns: 4 },
  { name: 'navigation', rows: navigation, columns: 3, keyColumns: 1 },
  { name: 'numpad', rows: numpad, columns: 4, keyColumns: 1 },
]

export const FLOATING_SHORTCUTS = [
  { label: 'Ctrl+C', codes: ['ControlLeft', 'KeyC'] },
  { label: 'Ctrl+V', codes: ['ControlLeft', 'KeyV'] },
  { label: 'Alt+Tab', codes: ['AltLeft', 'Tab'] },
  { label: 'Win+D', codes: ['MetaLeft', 'KeyD'] },
  { label: 'Ctrl+Alt+Del', codes: ['ControlLeft', 'AltLeft', 'Delete'] },
  { label: 'Ctrl+Shift+Esc', codes: ['ControlLeft', 'ShiftLeft', 'Escape'] },
  { label: 'Win+R', codes: ['MetaLeft', 'KeyR'] },
]
