<template>
  <button v-if="unlock" class="rdp-audio-enable" type="button" @click="emit('activate')">{{ t('rdp.enableAudio') }}</button>
  <button
    v-else
    class="rdp-audio-toggle"
    type="button"
    role="switch"
    :aria-checked="enabled"
    :aria-label="t('rdp.audioPlayback')"
    :title="t(enabled ? 'rdp.disableAudio' : 'rdp.enableAudio')"
    :disabled="disabled"
    @click="emit('activate')"
  >
    <component :is="enabled ? Volume2 : VolumeX" :size="16" />
  </button>
</template>

<script setup lang="ts">
import { Volume2, VolumeX } from '@lucide/vue'
import { useI18n } from '../i18n'

defineProps<{ enabled?: boolean; disabled?: boolean; unlock?: boolean }>()
const emit = defineEmits<{ activate: [] }>()
const { t } = useI18n()
</script>

<style scoped>
.rdp-audio-toggle { display: inline-flex; align-items: center; justify-content: center; padding: 3px; border: 1px solid transparent; border-radius: var(--radius-sm); background: transparent; color: var(--text-muted); cursor: pointer; }
.rdp-audio-toggle[aria-checked="true"] { color: var(--el-color-primary); }
.rdp-audio-toggle:hover { background: var(--bg-hover); }
.rdp-audio-toggle:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
.rdp-audio-toggle:disabled { opacity: .5; cursor: not-allowed; }
.rdp-audio-enable {
  position: absolute; top: 12px; right: 12px; z-index: 5;
  padding: 8px 12px; border: 1px solid var(--el-border-color);
  border-radius: 6px; background: var(--el-bg-color); color: var(--el-text-color-primary); cursor: pointer;
}
</style>
