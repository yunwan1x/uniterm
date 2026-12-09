<template>
  <button class="rdp-window-button" type="button" :disabled="opening || disabled" :title="t('android.floating')" :aria-label="t('android.floating')" @click="open">
    <PictureInPicture2 :size="16" />
  </button>
  <button class="rdp-window-button" type="button" :disabled="disabled" :title="t('android.detachedWindow')" :aria-label="t('android.detachedWindow')" @click="openDetached">
    <ExternalLink :size="16" />
  </button>
</template>

<script setup lang="ts">
import { ExternalLink, PictureInPicture2 } from '@lucide/vue'
import type { useFloatingWindow } from '../android/useFloatingWindow'
import { useI18n } from '../i18n'

const props = defineProps<{ placement: ReturnType<typeof useFloatingWindow>; disabled: boolean }>()
const emit = defineEmits<{ 'before-open': [] }>()
const { opening } = props.placement
const { t } = useI18n()

function open() {
  emit('before-open')
  void props.placement.open()
}

function openDetached() {
  emit('before-open')
  props.placement.openWindow(t('android.popupBlocked'))
}
</script>

<style scoped>
.rdp-window-button { display: flex; padding: 3px; background: transparent; color: var(--text-muted); border: 0; cursor: pointer; }
.rdp-window-button:hover { color: var(--text-primary); background: var(--bg-hover); }
</style>
