<template>
  <Teleport :to="overlayTarget">
  <div v-show="active" ref="bounds" class="floating-keyboard-bounds">
    <section ref="panel" class="floating-keyboard" :class="{ expanded, dragging }" :style="{ left: `${position.x}px`, top: `${position.y}px` }"
      :aria-label="t('rdp.floatingKeyboard')" :aria-disabled="disabled" @pointerdown.stop="emit('release')" @mousedown.stop @wheel.stop @contextmenu.prevent @keydown.stop="onLocalKey" @keyup.stop @focusin.stop @focusout.stop>
      <header class="keyboard-header" @pointerdown="startHeaderDrag" @pointermove="moveDrag" @pointerup="stopDrag" @pointercancel="stopDrag" @lostpointercapture="stopDrag">
        <button class="keyboard-drag" :aria-label="t('rdp.keyboardMove')" :title="t('rdp.keyboardMove')" @pointerdown.prevent="startDrag" @pointermove="moveDrag" @pointerup="stopDrag" @pointercancel="stopDrag" @lostpointercapture="stopDrag" @keydown="moveWithKeys"><GripVertical :size="18" /></button>
        <Keyboard :size="17" class="keyboard-icon" />
        <span v-if="expanded" class="keyboard-title">{{ t('rdp.floatingKeyboard') }}</span>
        <div v-else class="compact-keys">
          <button v-for="key in compactKeys" :key="key.code" class="keycap" :class="{ selected: modifiers[key.code as Modifier], locked: modifiers[key.code as Modifier] === 'locked' }"
            :disabled="disabled" :aria-label="key.label" :aria-pressed="isModifier(key.code) ? !!modifiers[key.code as Modifier] : undefined"
            :title="isModifier(key.code) ? t('rdp.keyboardModifierHint') : key.label"
            @pointerdown="startHold($event, key.code)" @pointerup="finishHold" @pointercancel="cancelHold" @pointerleave="cancelHold" @click="press(key.code)">
            {{ key.label }}<Lock v-if="modifiers[key.code as Modifier] === 'locked'" :size="10" />
          </button>
          <span class="keyboard-divider" />
          <button v-for="key in FLOATING_SHORTCUTS.slice(0, 5)" :key="key.label" class="keycap shortcut" :disabled="disabled" @click="shortcut(key.codes)">{{ key.label }}</button>
        </div>
        <button class="keyboard-action" :aria-label="expanded ? t('rdp.keyboardCollapse') : t('rdp.keyboardExpand')" :title="expanded ? t('rdp.keyboardCollapse') : t('rdp.keyboardExpand')" :aria-expanded="expanded" @click="toggleExpanded"><ChevronDown v-if="expanded" :size="17" /><ChevronUp v-else :size="17" /></button>
        <button class="keyboard-action" :aria-label="t('rdp.keyboardClose')" :title="t('rdp.keyboardClose')" @click="close"><X :size="16" /></button>
      </header>
      <div v-if="expanded" class="keyboard-body">
        <div class="keyboard-shortcuts"><button v-for="key in FLOATING_SHORTCUTS" :key="key.label" class="keycap shortcut" :disabled="disabled" @click="shortcut(key.codes)">{{ key.label }}</button></div>
        <div class="keyboard-layout" :class="{ shifted: shiftActive }">
          <div v-for="section in KEYBOARD_SECTIONS" :key="section.name" class="keyboard-section"
            :style="{ gridTemplateColumns: `repeat(${section.columns}, minmax(0, 1fr))` }">
            <template v-for="(row, rowIndex) in section.rows" :key="rowIndex">
              <button v-for="key in row" :key="key.code" class="keycap"
                :style="{ gridColumn: `${key.column || 'auto'} / span ${key.columns || section.keyColumns}`, gridRow: `${rowIndex + 1} / span ${key.rows || 1}` }"
                :class="{ selected: modifiers[key.code as Modifier], locked: modifiers[key.code as Modifier] === 'locked' }" :disabled="disabled"
                :aria-label="key.name || (key.shifted ? `${key.label} ${key.shifted}` : key.label)"
                :aria-pressed="isModifier(key.code) ? !!modifiers[key.code as Modifier] : undefined"
                :title="isModifier(key.code) ? t('rdp.keyboardModifierHint') : key.name || (key.shifted ? `${key.label} ${key.shifted}` : key.label)"
                @pointerdown="startHold($event, key.code)" @pointerup="finishHold" @pointercancel="cancelHold" @pointerleave="cancelHold" @click="press(key.code)">
                <span v-if="key.shifted" class="key-legends"><span class="key-shifted">{{ key.shifted }}</span><span class="key-base">{{ key.label }}</span></span>
                <template v-else>{{ key.label }}</template>
                <Lock v-if="modifiers[key.code as Modifier] === 'locked'" :size="10" />
              </button>
            </template>
          </div>
        </div>
        <footer>{{ t('rdp.keyboardModifierHint') }}</footer>
      </div>
    </section>
  </div>
  </Teleport>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, onMounted, onBeforeUnmount, onActivated, onDeactivated, nextTick, watch } from 'vue'
import { Keyboard, GripVertical, ChevronUp, ChevronDown, X, Lock } from '@lucide/vue'
import { useI18n } from '../i18n'
import { MODIFIERS, KEYBOARD_SECTIONS, FLOATING_SHORTCUTS, toggleModifier, consumeKey, clampKeyboard, type Modifier, type ModifierState } from '../utils/floatingKeyboard'
const props = defineProps<{ disabled?: boolean }>()
const emit = defineEmits<{ send: [codes: string[]]; release: []; close: [] }>()
const { t } = useI18n()
const bounds = ref<HTMLElement>(), panel = ref<HTMLElement>()
const overlayTarget = shallowRef<Element>(document.body)
const active = ref(true)
// The browser only displays descendants of the fullscreen element in fullscreen.
function syncOverlayTarget() {
  stopDrag()
  overlayTarget.value = document.fullscreenElement || document.body
  nextTick(place)
}
function onViewportResize() { stopDrag(); nextTick(place) }
const expanded = ref(false), dragging = ref(false), modifiers = ref<ModifierState>({})
const shiftActive = computed(() => !!(modifiers.value.ShiftLeft || modifiers.value.ShiftRight))
const position = ref({ x: 0, y: 0 })
const compactKeys = [{ label: 'Esc', code: 'Escape' }, { label: 'Tab', code: 'Tab' }, { label: 'Ctrl', code: 'ControlLeft' }, { label: 'Alt', code: 'AltLeft' }, { label: 'Shift', code: 'ShiftLeft' }, { label: 'Win', code: 'MetaLeft' }]
const storageKey = 'uniterm.rdp.floatingKeyboard.position.v1'
let anchor = { x: .5, y: .94 }
let observer: ResizeObserver | undefined
let holdTimer: ReturnType<typeof setTimeout> | undefined
let holdCode: string | undefined
let drag: { id: number; x: number; y: number; left: number; top: number; target: HTMLElement } | undefined
function isModifier(code: string): code is Modifier { return (MODIFIERS as readonly string[]).includes(code) }
function cancelHold() { clearTimeout(holdTimer); holdTimer = undefined; holdCode = undefined }
function finishHold() { clearTimeout(holdTimer); holdTimer = undefined }
function startHold(event: PointerEvent, code: string) {
  cancelHold()
  if (props.disabled || !isModifier(code) || event.button !== 0) return
  holdTimer = setTimeout(() => { modifiers.value = toggleModifier(modifiers.value, code, true); holdCode = code }, 500)
}
function press(code: string) {
  if (props.disabled) return
  if (holdCode === code) { cancelHold(); return }
  cancelHold()
  if (isModifier(code)) modifiers.value = toggleModifier(modifiers.value, code)
  else { const next = consumeKey(modifiers.value, code); modifiers.value = next.state; emit('send', next.codes) }
}
function shortcut(codes: string[]) { if (!props.disabled) { reset(); emit('send', codes) } }
function reset() { cancelHold(); modifiers.value = {}; emit('release') }
function toggleExpanded() { reset(); expanded.value = !expanded.value; nextTick(place) }
function close() { reset(); emit('close') }
function sizes() { return { w: bounds.value?.clientWidth || 0, h: bounds.value?.clientHeight || 0, pw: panel.value?.offsetWidth || 0, ph: panel.value?.offsetHeight || 0 } }
function place() { const { w,h,pw,ph } = sizes(); position.value = clampKeyboard(anchor.x * Math.max(0,w-pw), anchor.y * Math.max(0,h-ph), w,h,pw,ph) }
function remember() {
  const { w,h,pw,ph } = sizes()
  anchor = { x: w > pw ? position.value.x/(w-pw) : anchor.x, y: h > ph ? position.value.y/(h-ph) : anchor.y }
  try { localStorage.setItem(storageKey, JSON.stringify(anchor)) } catch { /* Storage may be disabled. */ }
}
function onLocalKey(e: KeyboardEvent) { if (e.code === 'Escape') { e.preventDefault(); close() } }
function startHeaderDrag(e: PointerEvent) {
  if (!(e.target as HTMLElement).closest('button')) { e.preventDefault(); startDrag(e) }
}
function startDrag(e: PointerEvent) {
  if (e.button !== 0) return
  cancelHold(); emit('release')
  const target = e.currentTarget as HTMLElement
  target.setPointerCapture(e.pointerId)
  drag = { id:e.pointerId, x:e.clientX, y:e.clientY, left:position.value.x, top:position.value.y, target }; dragging.value = true
}
function moveDrag(e: PointerEvent) {
  if (!drag || drag.id !== e.pointerId) return
  const { w,h,pw,ph } = sizes(); position.value = clampKeyboard(drag.left+e.clientX-drag.x, drag.top+e.clientY-drag.y, w,h,pw,ph)
}
function stopDrag() {
  if (!drag) return
  const previous = drag; drag = undefined; dragging.value = false
  if (previous.target.hasPointerCapture(previous.id)) previous.target.releasePointerCapture(previous.id)
  remember()
}
function moveWithKeys(e: KeyboardEvent) {
  if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.code)) return
  e.preventDefault(); const { w,h,pw,ph } = sizes()
  position.value = clampKeyboard(position.value.x+(e.code === 'ArrowRight' ? 16 : e.code === 'ArrowLeft' ? -16 : 0), position.value.y+(e.code === 'ArrowDown' ? 16 : e.code === 'ArrowUp' ? -16 : 0), w,h,pw,ph); remember()
}
function onBlur() { stopDrag(); reset() }
function visibility() { if (document.hidden) onBlur() }
watch(() => props.disabled, value => { if (value) onBlur() })
onMounted(() => {
  try { const saved = JSON.parse(localStorage.getItem(storageKey) || 'null'); if (saved && [saved.x,saved.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) anchor = saved } catch { /* Ignore invalid storage. */ }
  observer = new ResizeObserver(() => { if (!bounds.value?.clientWidth) onBlur(); else if (!dragging.value) place() })
  if (bounds.value) observer.observe(bounds.value)
  if (panel.value) observer.observe(panel.value)
  syncOverlayTarget(); window.addEventListener('resize', onViewportResize); document.addEventListener('fullscreenchange', syncOverlayTarget)
  place(); window.addEventListener('blur', onBlur); document.addEventListener('visibilitychange', visibility)
})
onActivated(() => { active.value = true; syncOverlayTarget() })
onDeactivated(() => { active.value = false; onBlur() })
onBeforeUnmount(() => { window.removeEventListener('resize', onViewportResize); document.removeEventListener('fullscreenchange', syncOverlayTarget); observer?.disconnect(); stopDrag(); reset(); window.removeEventListener('blur', onBlur); document.removeEventListener('visibilitychange', visibility) })
</script>
<style scoped>
.floating-keyboard-bounds { position: fixed; inset: 0; pointer-events: none; z-index: 1000; overflow: hidden; }
.floating-keyboard { position: absolute; pointer-events: auto; display: flex; flex-direction: column; max-height: calc(100% - 16px); overflow: hidden; width: max-content; max-width: calc(100% - 16px); box-sizing: border-box; color: var(--text-primary); background: var(--bg-elevated); border: 1px solid var(--border-subtle); border-radius: 14px; box-shadow: var(--shadow-lg); user-select: none; }
.floating-keyboard.expanded { width: 1060px; }
.keyboard-header { flex-shrink: 0; touch-action: none; display: flex; align-items: center; gap: 7px; padding: 8px; min-width: 0; }
.keyboard-title { flex: 1; font-size: 13px; font-weight: 600; }
.keyboard-icon { flex-shrink: 0; color: var(--text-secondary); }
.keyboard-drag, .keyboard-action { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; width: 28px; height: 30px; border: 0; border-radius: 6px; color: var(--text-secondary); background: transparent; cursor: pointer; }
.keyboard-drag { cursor: grab; touch-action: none; }
.dragging .keyboard-drag { cursor: grabbing; }
.keyboard-action:hover, .keyboard-drag:hover { background: var(--bg-surface); color: var(--text-primary); }
.compact-keys { display: flex; align-items: center; gap: 5px; overflow-x: auto; min-width: 0; scrollbar-width: thin; }
.keycap { display: inline-flex; align-items: center; justify-content: center; gap: 3px; min-width: 32px; height: 32px; padding: 0 9px; color: inherit; background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: 7px; line-height: 1.2; font-family: inherit; font-size: 12px; white-space: nowrap; cursor: pointer; box-shadow: var(--shadow-sm); touch-action: manipulation; }
.keycap:hover:not(:disabled) { border-color: var(--accent); }
.keycap:active:not(:disabled) { transform: translateY(1px); }
.keycap.selected { color: var(--accent); background: var(--accent-subtle); border-color: var(--accent); }
.keycap.locked { background: var(--accent); color: var(--on-accent); }
.keycap:disabled { opacity: .4; cursor: default; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.keyboard-divider { height: 20px; border-left: 1px solid var(--border-subtle); margin: 0 4px; }
.keyboard-body { min-height: 0; padding: 0 12px 10px; max-height: min(380px, 65vh); overflow: auto; scrollbar-width: thin; }
.keyboard-shortcuts { display: flex; gap: 6px; padding: 4px 0 12px; overflow-x: auto; }
.shortcut { flex-shrink: 0; }
.keyboard-layout { display: grid; grid-template-columns: minmax(0, 15fr) minmax(0, 3.6fr) minmax(0, 4.2fr); gap: 10px; min-width: 920px; padding: 2px 2px 5px; }
.keyboard-section { display: grid; grid-template-rows: repeat(6, var(--keyboard-key-height, 38px)); row-gap: 5px; }
.keyboard-section .keycap { min-width: 0; height: auto; margin-inline: 2px; padding: 0 2px; }
.key-legends { display: grid; gap: 2px; }
.key-shifted { color: var(--text-secondary); }
.shifted .key-shifted { color: var(--accent); font-weight: 700; }
.shifted .key-base { color: var(--text-secondary); }
footer { color: var(--text-secondary); font-size: 11px; padding-top: 5px; }
@media (pointer: coarse) { .keyboard-section { --keyboard-key-height: 42px; } .keycap { min-height: 40px; } .keyboard-action, .keyboard-drag { min-width: 36px; min-height: 40px; } }
</style>
