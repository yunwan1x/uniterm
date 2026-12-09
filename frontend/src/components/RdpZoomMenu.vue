<template>
  <el-popover
    :placement="fullscreen ? 'bottom-start' : 'top-start'"
    :width="304"
    :teleported="false"
    :disabled="disabled"
    popper-class="rdp-zoom-popover"
    trigger="click"
    @show="onShow"
    @hide="onHide"
  >
    <template #reference>
      <button ref="trigger" type="button" class="rdp-zoom-trigger" :disabled="disabled"
        :aria-label="`${t('remoteDesktop.scale')} ${triggerLabel}`" aria-haspopup="dialog" :aria-expanded="open">
        <Monitor :size="13" aria-hidden="true" />
        <span>{{ triggerLabel }}</span>
        <ChevronDown :size="12" aria-hidden="true" />
      </button>
    </template>
    <template #default="{ hide }">
      <div ref="panel" class="rdp-zoom-panel" role="dialog" :aria-label="t('remoteDesktop.scale')"
        @keydown.stop @keyup.stop @keydown.esc.prevent="close(hide)" @wheel.stop>
        <strong class="rdp-zoom-title">{{ t('remoteDesktop.scale') }}</strong>
        <div class="rdp-zoom-modes" role="group" :aria-label="t('rdp.zoomTarget')">
          <button type="button" :aria-pressed="mode === 'client'" @click="emit('update:mode', 'client')">
            {{ t('rdp.clientZoom') }}
          </button>
          <button type="button" :disabled="!remoteAvailable" :aria-pressed="mode === 'remote'" @click="emit('update:mode', 'remote')">
            {{ t('rdp.remoteZoom') }}
          </button>
        </div>
        <p class="rdp-zoom-hint">{{ t(hint) }}</p>
        <div v-if="mode === 'remote'" class="rdp-zoom-options">
          <button v-for="choice in remoteChoices" :key="choice ?? 'auto'" type="button"
            :aria-pressed="remoteScale === choice" @click="emit('update:remoteScale', choice); close(hide)">
            {{ remoteLabel(choice) }}
            <Check v-if="remoteScale === choice" :size="15" aria-hidden="true" />
          </button>
        </div>
        <div v-else class="rdp-zoom-options">
          <button v-for="choice in clientChoices" :key="choice" type="button"
            :aria-pressed="zoom === choice" @click="emit('update:zoom', choice); close(hide)">
            {{ clientLabel(choice) }}
            <Check v-if="zoom === choice" :size="15" aria-hidden="true" />
          </button>
        </div>
      </div>
    </template>
  </el-popover>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { Check, ChevronDown, Monitor } from '@lucide/vue'
import { useI18n } from '../i18n'
import { releaseRemoteKeyboardFocus } from '../utils/remoteKeyboard'
import { REMOTE_SCALE_PRESETS, ZOOM_FACTORS, type RdpScaleMode, type RdpZoom } from '../utils/rdpZoom'

const props = defineProps<{
  zoom: RdpZoom
  mode: RdpScaleMode
  remoteScale: number | null
  remoteAvailable: boolean
  allowFit: boolean
  fullscreen?: boolean
  disabled?: boolean
}>()
const emit = defineEmits<{
  'update:zoom': [value: RdpZoom]
  'update:mode': [value: RdpScaleMode]
  'update:remoteScale': [value: number | null]
}>()
const { t } = useI18n()
const open = ref(false)
const panel = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const remoteChoices = [null, ...REMOTE_SCALE_PRESETS]
const clientChoices = computed<readonly RdpZoom[]>(() => props.allowFit
  ? ['adaptive', 'stretch', ...ZOOM_FACTORS] : ZOOM_FACTORS)
const hint = computed(() => props.mode === 'remote' ? 'rdp.remoteZoomHint'
  : props.remoteAvailable ? 'rdp.clientZoomHint' : 'rdp.remoteZoomUnavailable')

function clientLabel(choice: RdpZoom): string {
  if (choice === 'adaptive') return t('remoteDesktop.zoomFit')
  if (choice === 'stretch') return t('remoteDesktop.zoomStretch')
  return `${Math.round(choice * 100)}%`
}
function remoteLabel(choice: number | null): string {
  return choice === null ? t('rdp.zoomFollowDisplay') : `${choice}%`
}
const triggerLabel = computed(() => props.mode === 'remote'
  ? `${t('rdp.zoomRemoteShort')} ${remoteLabel(props.remoteScale)}`
  : `${t('rdp.zoomClientShort')} ${clientLabel(props.zoom)}`)

function onShow() {
  releaseRemoteKeyboardFocus()
  open.value = true
  void nextTick(() => panel.value?.querySelector<HTMLButtonElement>('.rdp-zoom-modes [aria-pressed="true"]')?.focus())
}
function onHide() { open.value = false }
function close(hide: () => void) {
  hide()
  trigger.value?.focus()
}
</script>

<style scoped>
:global(.el-popover.rdp-zoom-popover) {
  --el-popover-bg-color: var(--bg-elevated);
  --el-popover-border-color: var(--border-default);
  box-sizing: border-box;
  max-width: calc(100vw - 16px);
  padding: 12px;
  background: var(--bg-elevated);
  border-color: var(--border-default);
  border-radius: 8px;
}
.rdp-zoom-trigger {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 1px solid var(--border-default);
  border-radius: 4px;
  padding: 1px 6px;
  min-height: 1.125rem;
  background: var(--bg-elevated);
  color: var(--text-primary);
  font: inherit;
  white-space: nowrap;
  cursor: pointer;
}
.rdp-zoom-trigger:hover, .rdp-zoom-trigger[aria-expanded="true"] {
  border-color: var(--el-color-primary);
}
.rdp-zoom-panel { display: grid; gap: 8px; color: var(--text-primary); font-size: 13px; }
.rdp-zoom-title { font-size: 14px; }
.rdp-zoom-modes {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  border: 1px solid var(--border-default);
  border-radius: 5px;
  padding: 2px;
  gap: 2px;
  background: var(--bg-hover);
}
.rdp-zoom-modes button, .rdp-zoom-options button {
  min-height: 30px;
  border: 0;
  border-radius: 3px;
  padding: 4px 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.rdp-zoom-modes button[aria-pressed="true"] {
  background: color-mix(in srgb, var(--el-color-primary) 75%, #11253d);
  color: white;
}
.rdp-zoom-hint { margin: 0; color: var(--text-secondary); font-size: 12px; }
.rdp-zoom-options {
  display: grid;
  gap: 1px;
  overflow-y: auto;
  overscroll-behavior: contain;
  max-height: min(16rem, 40vh);
  border-top: 1px solid var(--border-subtle);
  padding-top: 4px;
  font-variant-numeric: tabular-nums;
}
.rdp-zoom-options button { display: flex; align-items: center; justify-content: space-between; text-align: start; }
.rdp-zoom-options button:hover { background: var(--bg-hover); }
.rdp-zoom-options button[aria-pressed="true"] {
  background: color-mix(in srgb, var(--el-color-primary) 18%, transparent);
  color: var(--text-primary);
}
.rdp-zoom-options svg { color: var(--el-color-primary); }
.rdp-zoom-trigger:disabled, .rdp-zoom-modes button:disabled { opacity: .5; cursor: default; }
button:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -2px; }
</style>
