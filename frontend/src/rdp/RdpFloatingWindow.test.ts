// @vitest-environment jsdom
import { createApp, h, nextTick, ref } from 'vue'
import { expect, it, vi } from 'vitest'
import { useFloatingWindow } from '../android/useFloatingWindow'
import RdpFloatingWindow from './RdpFloatingWindow.vue'

it('moves and restores the existing desktop canvas across window documents', async () => {
  const host = document.body.appendChild(document.createElement('div'))
  const frame = document.body.appendChild(document.createElement('iframe'))
  const child = frame.contentWindow!
  const open = vi.spyOn(window, 'open').mockReturnValue(child)
  const close = vi.spyOn(child, 'close').mockImplementation(() => {})
  const focus = vi.spyOn(child, 'focus').mockImplementation(() => {})
  let placement!: ReturnType<typeof useFloatingWindow>
  const app = createApp({
    setup() {
      const desktop = ref<HTMLElement | null>(null)
      placement = useFloatingWindow(desktop)
      return () => h(RdpFloatingWindow, { placement }, {
        default: () => h('div', { ref: desktop }, [h('canvas')]),
      })
    },
  })
  app.mount(host)
  try {
    const canvas = host.querySelector('canvas')
    expect(canvas).toBeTruthy()

    placement.openWindow()
    await nextTick()
    expect(child.document.querySelector('canvas')).toBe(canvas)
    expect(host.querySelector('canvas')).toBeNull()
    expect(host.querySelector('.rdp-window-placeholder')).toBeTruthy()

    await placement.restore()
    expect(host.querySelector('canvas')).toBe(canvas)
    expect(child.document.querySelector('canvas')).toBeNull()
    expect(close).toHaveBeenCalledOnce()
  } finally {
    app.unmount()
    open.mockRestore()
    close.mockRestore()
    focus.mockRestore()
    frame.remove()
    host.remove()
  }
})
