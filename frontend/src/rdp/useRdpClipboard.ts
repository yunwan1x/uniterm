import { computed, ref } from 'vue'
import {
  ClipboardAbortFileTransfer, ClipboardBeginFileTransfer, ClipboardFinishFileTransfer, ClipboardGetFiles,
  ClipboardReadFileChunkByID, ClipboardWriteFileChunk,
} from '../../bindings/github.com/ys-ll/uniterm/app'
import { readClipboardText, writeClipboard } from '../composables/useClipboardWrite'
import { isWebServerMode } from '../services/webSftpBridge'
import { RdpBrowserFiles, saveRdpBlob, type FileTask, type RemoteOffer } from '../utils/rdpBrowserFiles'
import { RdpClipboardSync, RdpInputQueue, type RdpClipboardContent } from '../utils/rdpClipboard'
import { normalizeClipboardImage, pasteImage, readClipboardImage, writeClipboardImage } from '../utils/rdpClipboardImage'
import { RdpFileTransfer, type FileRequest, type FileResponse, type RemoteFile } from '../utils/rdpFileTransfer'
import type { SessionBuilder } from './client'

type ClipboardModule = Pick<typeof import('./client'), 'ClipboardData' | 'DeviceEvent' | 'Extension' | 'InputTransaction'>
type ClipboardSession = Pick<Awaited<ReturnType<SessionBuilder['connect']>>, 'applyInputs' | 'invokeExtension' | 'onClipboardPaste'>
type ClipboardBuilder = Pick<SessionBuilder, 'remoteClipboardChangedCallback' | 'forceClipboardUpdateCallback'>
type RemoteClipboardData = Pick<InstanceType<ClipboardModule['ClipboardData']>, 'items' | 'free'>

export function useRdpClipboard(
  isConnected: () => boolean,
  hasFocus: () => boolean,
  log: (message: string) => void,
  describeError: (error: unknown) => string,
) {
  let active: { session: ClipboardSession; mod: ClipboardModule } | null = null
  let clipboardSync: RdpClipboardSync | null = null
  let fileTransfer: RdpFileTransfer | null = null
  const browserFilesEnabled = ref(false)
  const filesOpen = ref(false)
  const fileChannelReady = ref(false)
  const browserFilesError = ref('')
  const browserFileTasks = ref<FileTask[]>([])
  const remoteFileOffers = ref<RemoteOffer[]>([])
  const browserFiles = new RdpBrowserFiles(() => {
    browserFileTasks.value = browserFiles.tasks.map(t => ({ ...t }))
    remoteFileOffers.value = browserFiles.remote
  }, saveRdpBlob)
  const browserFileCount = computed(() => browserFileTasks.value.filter(t => ['preparing', 'ready', 'queued', 'transferring'].includes(t.state)).length || remoteFileOffers.value.length)
  async function selectBrowserFiles(files: File[]) {
    browserFilesError.value = ''
    try { await browserFiles.select(files) } catch (e) { browserFilesError.value = e instanceof Error ? e.message : 'failed' }
  }
  function downloadBrowserFiles(indices: number[]) {
    browserFilesError.value = ''
    try { browserFiles.download(indices) } catch { browserFilesError.value = 'tooMany' }
  }
  async function retryBrowserFile(id: string) {
    browserFilesError.value = ''
    try { await browserFiles.retry(id) } catch (e) { browserFilesError.value = e instanceof Error ? e.message : 'failed' }
  }
  let clipboardAck: { resolve: () => void; reject: (error: Error) => void } | null = null
  const inputQueue = new RdpInputQueue(error => log(`input/clipboard failed: ${describeError(error)}`))

  async function prepare(isCurrent: () => boolean) {
    const enabled = await isWebServerMode()
    if (isCurrent()) browserFilesEnabled.value = enabled
  }

  function configure(
    builder: ClipboardBuilder,
    addExtension: (name: string, value: unknown) => void,
    isCurrent: () => boolean,
  ) {
    builder.remoteClipboardChangedCallback((data: RemoteClipboardData) => {
      if (isCurrent()) onRemoteClipboard(data)
      else data?.free?.()
    })
    builder.forceClipboardUpdateCallback(() => {
      if (!isCurrent()) return
      clipboardSync?.requestFormatList().then(() => { if (isCurrent()) fileChannelReady.value = true }).catch(error => log(`clipboard initialization failed: ${describeError(error)}`))
    })
    addExtension('format_list_response_callback', (ok: boolean) => {
      if (!isCurrent()) return
      if (ok) clipboardAck?.resolve()
      else clipboardAck?.reject(new Error('Remote rejected clipboard formats'))
    })
    addExtension('file_contents_request_callback', (request: FileRequest) => {
      if (isCurrent()) fileTransfer?.onRequest(request)
    })
    addExtension('file_contents_response_callback', (response: FileResponse) => {
      if (isCurrent()) fileTransfer?.onResponse(response)
    })
    addExtension('lock_callback', (id: number) => {
      if (isCurrent()) fileTransfer?.lock(id)
    })
    addExtension('unlock_callback', (id: number) => {
      if (isCurrent()) fileTransfer?.unlock(id)
    })
    addExtension('locks_expired_callback', (ids: number[]) => {
      if (isCurrent()) ids.forEach(id => fileTransfer?.unlock(id))
    })
    addExtension('files_available_callback', (files: RemoteFile[], clipDataId?: number) => {
      if (!isCurrent()) return
      if (browserFilesEnabled.value) { clipboardSync?.invalidateLocal(); browserFiles.offerRemote(files, clipDataId); return }
      const transfer = fileTransfer
      if (!transfer) return
      transfer.cancelDownload()
      clipboardSync?.receiveFiles(() => transfer.download(files, clipDataId))
        .catch(error => log(`remote file copy failed: ${describeError(error)}`))
    })
  }

  function attach(connectedSession: ClipboardSession, mod: ClipboardModule) {
    active = { session: connectedSession, mod }
    clipboardSync = new RdpClipboardSync({
      read: async () => {
        if (browserFilesEnabled.value) {
          if (browserFiles.armed) { const files = browserFiles.localFiles(); return files.length ? { kind: 'files', files } : null }
          if (browserFiles.remoteActive) return null
        }
        // CF_HDROP takes precedence: Explorer may also expose a text path.
        const files = await ClipboardGetFiles()
        if (files.length) return { kind: 'files', files }
        const png = await readClipboardImage()
        if (png) return { kind: 'image', png }
        const text = await readClipboardText()
        return text ? { kind: 'text', text } : null
      },
      publish: content => advertiseClipboard(connectedSession, async () => {
        if (content.kind === 'files') {
          fileTransfer?.setLocalFiles(content.files)
          await connectedSession.invokeExtension(new mod.Extension('initiate_file_copy', content.files))
        } else {
          fileTransfer?.setLocalFiles([])
          const data = new mod.ClipboardData()
          try {
            if (content.kind === 'image') data.addBinary('image/png', content.png)
            else data.addText('text/plain', content.text)
            await connectedSession.onClipboardPaste(data)
          } finally { data.free() }
        }
      }),
      writeText: writeClipboard,
      writeImage: writeClipboardImage,
    })
    fileTransfer = new RdpFileTransfer({
      invoke: (name, value) => connectedSession.invokeExtension(new mod.Extension(name, value)),
      readChunk: ClipboardReadFileChunkByID,
      readBytes: browserFilesEnabled.value ? (id, offset, size) => browserFiles.readBytes(id, offset, size) : undefined,
      served: browserFilesEnabled.value ? (file, offset, size) => browserFiles.served(file, offset, size) : undefined,
      getFiles: ClipboardGetFiles,
      begin: ClipboardBeginFileTransfer,
      writeChunk: ClipboardWriteFileChunk,
      finish: ClipboardFinishFileTransfer,
      abort: ClipboardAbortFileTransfer,
      log: log,
    })
    if (browserFilesEnabled.value) browserFiles.attach(fileTransfer, async () => {
      if (!clipboardSync || !fileChannelReady.value) throw new Error('Clipboard not ready')
      clipboardSync.invalidateLocal()
      await clipboardSync.sync()
    })
    startPolling()
  }

  function onRemoteClipboard(clipboardData: RemoteClipboardData) {
    let items: ReturnType<RemoteClipboardData['items']> = []
    try {
      items = clipboardData?.items?.() ?? []
      const image = items.find(item => item.mimeType() === 'image/png')
      if (image) {
        const png = image.value()
        if (png instanceof Uint8Array) {
          if (browserFilesEnabled.value) browserFiles.remoteText()
          fileTransfer?.cancelDownload()
          clipboardSync?.receiveImage(png).catch(error => log(`remote image clipboard write failed: ${describeError(error)}`))
          return
        }
      }
      for (const item of items) {
        if (item.mimeType() === 'text/plain') {
          const value = item.value()
          if (typeof value === 'string') {
            if (browserFilesEnabled.value) browserFiles.remoteText()
            fileTransfer?.cancelDownload()
            clipboardSync?.receiveText(value).catch(error => log(`remote clipboard write failed: ${describeError(error)}`))
          }
          break
        }
      }
    } catch (e) {
      log(`clipboard read failed: ${String(e)}`)
    } finally {
      for (const item of items) item.free?.()
      clipboardData?.free?.()
    }
  }

  function onPaste(e: ClipboardEvent) {
    const target = active
    if (!target) return
    const image = pasteImage(e.clipboardData)
    const text = e.clipboardData?.getData('text')
    if (!image && !text) return
    e.preventDefault()
    const { session, mod } = target
    queueSynchronizedPaste(async () => {
      if (active !== target) return false
      let content: string | RdpClipboardContent = text ?? ''
      if (image) {
        // Explorer file copies may also expose image MIME data. Keep file-copy
        // semantics when the native clipboard explicitly contains file paths.
        const files = await ClipboardGetFiles()
        content = files.length ? { kind: 'files', files } : { kind: 'image', png: await normalizeClipboardImage(image) }
      }
      return active === target && await syncLocalClipboardNow(content)
    }, () => {
      if (active !== target) return
      const tx = new mod.InputTransaction()
      for (const [code, down] of [[0x1d, true], [0x2f, true], [0x2f, false], [0x1d, false]] as const) {
        tx.addEvent(down ? mod.DeviceEvent.keyPressed(code) : mod.DeviceEvent.keyReleased(code))
      }
      session.applyInputs(tx)
    })
  }

  // ── Local clipboard push (mstsc-style) ──
  // The webview has no clipboard-change event, so poll the local clipboard
  // while the session is live and push it to the remote whenever it changes.
  // By the time the user presses Ctrl+V in the remote app the content is
  // already there — no paste-time race.
  let clipPollTimer: ReturnType<typeof setInterval> | null = null

  async function syncLocalClipboardNow(content?: string | RdpClipboardContent): Promise<boolean> {
    if (content !== undefined && browserFilesEnabled.value) browserFiles.remoteText()
    return isConnected() && (await clipboardSync?.syncForPaste(content)) === true
  }

  async function advertiseClipboard(target: ClipboardSession, send: () => Promise<void>): Promise<void> {
    if (active?.session !== target) return
    // onClipboardPaste only queues a Rust event. Its promise does NOT mean
    // the remote has accepted the formats. Wait for the CLIPRDR response.
    let timer: ReturnType<typeof setTimeout> | undefined
    let acknowledgement: typeof clipboardAck = null
    const accepted = new Promise<void>((resolve, reject) => {
      acknowledgement = { resolve, reject }
      clipboardAck = acknowledgement
      timer = setTimeout(() => reject(new Error('Clipboard format acknowledgement timed out')), 5000)
    })
    try {
      await Promise.all([send(), accepted])
    } finally {
      clearTimeout(timer)
      if (clipboardAck === acknowledgement) clipboardAck = null
    }
  }

  function startPolling() {
    if (clipPollTimer !== null) clearInterval(clipPollTimer)
    clipPollTimer = setInterval(() => {
      // Hidden tabs must not replace the clipboard of another remote session.
      if (!hasFocus()) return
      syncLocalClipboardNow().catch(error => log(`local clipboard sync failed: ${describeError(error)}`))
    }, 1000)
  }

  function dispose() {
    active = null
    fileChannelReady.value = false
    browserFiles.detach()
    if (clipPollTimer !== null) {
      clearInterval(clipPollTimer)
      clipPollTimer = null
    }
    clipboardSync?.dispose()
    clipboardSync = null
    clipboardAck?.reject(new Error('RDP session closed'))
    clipboardAck = null
    fileTransfer?.dispose()
    fileTransfer = null
    inputQueue.clear()
  }

  function queueSynchronizedPaste(prepare: () => Promise<boolean>, action: () => void) {
    let synchronized = false
    inputQueue.enqueue(async () => {
      synchronized = await prepare()
      if (!synchronized) throw new Error('Current clipboard could not be synchronized')
    })
    inputQueue.enqueue(() => { if (synchronized) action() })
  }

  function queueInput(action: () => void, syncClipboard = false) {
    if (syncClipboard) queueSynchronizedPaste(syncLocalClipboardNow, action)
    else inputQueue.enqueue(action)
  }

  return {
    browserFilesEnabled, filesOpen, fileChannelReady, browserFilesError,
    browserFileTasks, remoteFileOffers, browserFileCount,
    selectBrowserFiles, downloadBrowserFiles, retryBrowserFile,
    cancelBrowserFile: (id: string) => browserFiles.cancel(id),
    clearBrowserFiles: () => browserFiles.clearFinished(),
    prepare, configure, attach, dispose, onPaste, queueInput,
    clearInput: () => inputQueue.clear(),
  }
}
