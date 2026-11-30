import { ref, type Ref } from 'vue'
import { RdpAudioPlayer } from '../utils/rdpAudio'

export function useRdpAudio(canvas: Ref<HTMLCanvasElement | null>, onError: (error: unknown) => void) {
  const enabled = ref(true)
  const blocked = ref(false)
  let player: RdpAudioPlayer | null = null

  function unlock() {
    if (enabled.value) player?.unlock()
  }

  function toggle() {
    enabled.value = !enabled.value
    player?.setEnabled(enabled.value)
    blocked.value = false
    unlock()
  }

  async function configure(
    addExtension: (name: string, value: unknown) => void,
    worker: boolean,
    isCurrent: () => boolean,
  ) {
    player?.dispose()
    const current = new RdpAudioPlayer(value => {
      if (isCurrent()) blocked.value = value
    })
    current.setEnabled(enabled.value)
    player = current
    current.unlock()

    function writeStats() {
      if (isCurrent() && canvas.value) canvas.value.dataset.rdpAudioStats = JSON.stringify(current.getStats())
    }
    current.onStats(writeStats)
    if (worker) {
      const port = await current.createInputPort()
      if (!isCurrent()) {
        port?.close()
        current.dispose()
        return
      }
      if (port) addExtension('audio_port', port)
    }

    let nextStats = 0
    addExtension('audio_callback', (kind: string, data: Uint8Array | number, rate?: number, channels?: number, bits?: number) => {
      if (!isCurrent()) return
      try {
        if (kind === 'pcm' && data instanceof Uint8Array) current.pcm(data, rate!, channels!, bits!)
        else if (kind === 'volume' && typeof data === 'number') current.setVolume(data, rate!)
        else if (kind === 'close') current.end()
        if (canvas.value && (performance.now() >= nextStats || kind === 'close')) {
          writeStats()
          nextStats = performance.now() + 1000
        }
      } catch (error) {
        onError(error)
      }
    })
  }

  function dispose() {
    player?.dispose()
    player = null
    blocked.value = false
  }

  return { enabled, blocked, unlock, toggle, configure, dispose }
}
