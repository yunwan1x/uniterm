import { ref } from 'vue'
import { beforeEach, expect, it, vi } from 'vitest'
import { useRdpAudio } from './useRdpAudio'

const { players, createInputPort } = vi.hoisted(() => ({
  players: [] as {
    setEnabled: ReturnType<typeof vi.fn>
    dispose: ReturnType<typeof vi.fn>
  }[],
  createInputPort: vi.fn(),
}))

vi.mock('../utils/rdpAudio', () => ({
  RdpAudioPlayer: class {
    setEnabled = vi.fn()
    dispose = vi.fn()
    createInputPort = createInputPort
    unlock = vi.fn()
    onStats = vi.fn()
    constructor() {
      players.push(this)
    }
  },
}))

beforeEach(() => {
  players.length = 0
  createInputPort.mockReset()
})

it('preserves mute when replacing a session player and releases the old player', async () => {
  const audio = useRdpAudio(ref(null), vi.fn())
  const add = vi.fn()
  await audio.configure(add, false, () => true)
  audio.toggle()
  audio.dispose()
  await audio.configure(add, false, () => true)
  expect(players[0].dispose).toHaveBeenCalledOnce()
  expect(players[1].setEnabled).toHaveBeenCalledWith(false)
  expect(add).toHaveBeenLastCalledWith('audio_callback', expect.any(Function))
  audio.dispose()
})

it('closes a worker audio port delivered after the session closes', async () => {
  const audio = useRdpAudio(ref(null), vi.fn())
  let current = true
  const add = vi.fn()
  const port = { close: vi.fn() }
  let resolvePort!: (value: typeof port) => void
  createInputPort.mockReturnValueOnce(new Promise(resolve => { resolvePort = resolve }))

  const pending = audio.configure(add, true, () => current)
  current = false
  audio.dispose()
  resolvePort(port)
  await pending

  expect(createInputPort).toHaveBeenCalledOnce()
  expect(port.close).toHaveBeenCalledOnce()
  expect(add).not.toHaveBeenCalled()
})
