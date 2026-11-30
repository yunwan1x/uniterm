<template>
  <div class="rdp-window-host">
    <div v-if="floating" class="rdp-window-placeholder">
      <p>{{ t('rdp.floatingActive') }}</p>
      <button type="button" @click="restore">{{ t('android.restore') }}</button>
      <button type="button" @click="focus">{{ t('android.focusFloating') }}</button>
    </div>
    <p v-if="notice" class="rdp-window-notice" role="status">{{ notice }}</p>
    <Teleport :to="target || 'body'" :disabled="!floating">
      <div class="rdp-window-desktop" :class="{ 'rdp-window-page': kind === 'page' }" :style="style">
        <slot />
        <template v-if="kind === 'page'">
          <div class="rdp-window-drag" @pointerdown="drag($event)" />
          <div class="rdp-window-resize" @pointerdown="drag($event, true)" />
        </template>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import type { useFloatingWindow } from '../android/useFloatingWindow'
import { useI18n } from '../i18n'

const props = defineProps<{ placement: ReturnType<typeof useFloatingWindow> }>()
const { kind, floating, target, style, notice, restore, focus, drag } = props.placement
const { t } = useI18n()
</script>

<style scoped>
.rdp-window-host,
.rdp-window-desktop { width: 100%; height: 100%; position: relative; }
.rdp-window-placeholder { height: 100%; display: flex; flex-direction: column; gap: 12px; align-items: center; justify-content: center; color: var(--text-primary); }
.rdp-window-placeholder button { padding: 8px 16px; border-radius: var(--radius-sm); background: var(--bg-elevated); color: var(--text-primary); border: 1px solid var(--border-default); cursor: pointer; }
.rdp-window-notice { position: absolute; bottom: 32px; left: 12px; z-index: 20; color: var(--error); }
.rdp-window-page { position: fixed; z-index: 2500; box-shadow: 0 8px 32px #0005; }
.rdp-window-drag { position: absolute; top: 0; left: 0; right: 0; height: 8px; z-index: 30; cursor: move; }
.rdp-window-resize { position: absolute; bottom: 0; right: 0; width: 12px; height: 12px; z-index: 30; cursor: nwse-resize; }
</style>
