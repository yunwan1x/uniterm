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

it('suppresses a browser paste before the clipboard channel is ready and retries after acknowledgement', async () => {
  const log = vi.fn()
  const clipboard = useRdpClipboard(() => true, () => true, log, String)
  const builder = { remoteClipboardChangedCallback: vi.fn(), forceClipboardUpdateCallback: vi.fn() }
  const extensions = new Map<string, unknown>()
  const session = { applyInputs: vi.fn(), invokeExtension: vi.fn(), onClipboardPaste: vi.fn(async () => {}) }
  clipboard.configure(builder, (name, value) => extensions.set(name, value), () => true)
  clipboard.attach(session, client)
  const onFormatResponse = extensions.get('format_list_response_callback') as (accepted: boolean) => void
  const event = { clipboardData: { getData: () => 'fresh local text' }, preventDefault: vi.fn() }

  try {
    clipboard.onPaste(event as unknown as ClipboardEvent)
    await vi.waitFor(() => expect(log).toHaveBeenCalledWith(expect.stringContaining('Current clipboard could not be synchronized')))
    expect(session.onClipboardPaste).not.toHaveBeenCalled()
    expect(session.applyInputs).not.toHaveBeenCalled()

    builder.forceClipboardUpdateCallback.mock.calls[0][0]()
    await vi.waitFor(() => expect(session.onClipboardPaste).toHaveBeenCalledTimes(1))
    onFormatResponse(true)
    await vi.waitFor(() => expect(clipboard.fileChannelReady.value).toBe(true))

    clipboard.onPaste(event as unknown as ClipboardEvent)
    await vi.waitFor(() => expect(session.onClipboardPaste).toHaveBeenCalledTimes(2))
    expect(session.applyInputs).not.toHaveBeenCalled()
    onFormatResponse(true)
    await vi.waitFor(() => expect(session.applyInputs).toHaveBeenCalledOnce())
  } finally {
    clipboard.dispose()
  }
})

it('skips an unsynchronized native paste key and still sends subsequent key releases', async () => {
  const clipboard = useRdpClipboard(() => true, () => true, vi.fn(), String)
  const session = { applyInputs: vi.fn(), invokeExtension: vi.fn(), onClipboardPaste: vi.fn(async () => {}) }
  const paste = vi.fn()
  const release = vi.fn()
  clipboard.attach(session, client)
  try {
    clipboard.queueInput(paste, true)
    clipboard.queueInput(release)
    await vi.waitFor(() => expect(release).toHaveBeenCalledOnce())
    expect(paste).not.toHaveBeenCalled()
  } finally {
    clipboard.dispose()
  }
})
