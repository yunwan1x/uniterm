import { expect, it, vi } from 'vitest'
import * as client from './client'
import { useRdpClipboard } from './useRdpClipboard'

vi.mock('../../bindings/github.com/ys-ll/uniterm/app', () => ({
  ClipboardAbortFileTransfer: vi.fn(),
  ClipboardBeginFileTransfer: vi.fn(),
  ClipboardFinishFileTransfer: vi.fn(),
  ClipboardGetFiles: vi.fn(async () => []),
  ClipboardReadFileChunkByID: vi.fn(),
  ClipboardWriteFileChunk: vi.fn(),
}))
vi.mock('../composables/useClipboardWrite', () => ({
  readClipboardText: vi.fn(async () => ''),
  writeClipboard: vi.fn(async () => true),
}))
vi.mock('../services/webSftpBridge', () => ({ isWebServerMode: vi.fn(async () => false) }))
vi.mock('../utils/rdpClipboardImage', () => ({
  normalizeClipboardImage: vi.fn(),
  pasteImage: vi.fn(() => null),
  readClipboardImage: vi.fn(async () => null),
  writeClipboardImage: vi.fn(),
}))

it('releases late clipboard data and drops a paste waiting on the closed session', async () => {
  const clipboard = useRdpClipboard(() => true, () => true, vi.fn(), String)
  const builder = { remoteClipboardChangedCallback: vi.fn(), forceClipboardUpdateCallback: vi.fn() }
  const extensions = new Map<string, unknown>()
  const session = { applyInputs: vi.fn(), invokeExtension: vi.fn(), onClipboardPaste: vi.fn(async () => {}) }
  let current = true
  const isCurrent = () => current
  await clipboard.prepare(isCurrent)
  clipboard.configure(builder, (name, value) => extensions.set(name, value), isCurrent)
  clipboard.attach(session, client)
  const onFormatResponse = extensions.get('format_list_response_callback') as (accepted: boolean) => void

  try {
    builder.forceClipboardUpdateCallback.mock.calls[0][0]()
    await vi.waitFor(() => expect(session.onClipboardPaste).toHaveBeenCalledTimes(1))
    onFormatResponse(true)
    await vi.waitFor(() => expect(clipboard.fileChannelReady.value).toBe(true))

    const event = { clipboardData: { getData: () => 'hello' }, preventDefault: vi.fn() }
    clipboard.onPaste(event as unknown as ClipboardEvent)
    await vi.waitFor(() => expect(session.onClipboardPaste).toHaveBeenCalledTimes(2))

    current = false
    clipboard.dispose()
    const lateData = { items: vi.fn(), free: vi.fn() }
    builder.remoteClipboardChangedCallback.mock.calls[0][0](lateData)
    onFormatResponse(true)
    await Promise.resolve()

    expect(lateData.items).not.toHaveBeenCalled()
    expect(lateData.free).toHaveBeenCalledOnce()
    expect(session.applyInputs).not.toHaveBeenCalled()
  } finally {
    clipboard.dispose()
  }
})
