// @vitest-environment jsdom
import { createApp, defineComponent, h, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'
import { resetColumns, setColumnVisible } from '../composables/useTableColumns'
import DBQueryEditor from './DBQueryEditor.vue'

vi.mock('../../bindings/github.com/ys-ll/uniterm/app', () => ({
  DBDefaultTableQuery: vi.fn(async () => 'SELECT id, name, status FROM accounts'),
  DBBrowseTable: vi.fn(async () => ({
    columns: ['id', 'name', 'status'].map(name => ({ name, type: 'text' })),
    rows: [{ id: '1', name: 'Ada', status: 'active' }],
  })),
  LogMessage: vi.fn(),
}))
vi.mock('./SyntaxEditor.vue', () => ({ default: defineComponent({}) }))
vi.mock('./DBResultGrid.vue', () => ({
  default: defineComponent({
    props: { columns: { type: Array<{ name: string }>, default: () => [] }, showActions: Boolean },
    setup: props => () => h('div', { 'data-visible-columns': props.columns.map(column => column.name).join(','), 'data-actions-visible': String(props.showActions) }),
  }),
}))
vi.mock('./TableColumnPicker.vue', () => ({
  default: defineComponent({
    props: { tableKey: String, columns: { type: Array<{ key: string; required?: boolean }>, default: () => [] } },
    setup: props => () => h('div', {
      'data-picker-key': props.tableKey,
      'data-required': props.columns.filter(column => column.required).map(column => column.key).join(','),
    }),
  }),
}))
vi.mock('../services/llm', () => ({ chat: vi.fn() }))
vi.mock('../services/message', () => ({ msg: { error: vi.fn() } }))
vi.mock('../services/webSftpBridge', () => ({}))

it('restores saved result-column preferences and forwards changes from the toolbar to the grid', async () => {
  const key = 'db:result:["id","name","status"]'
  localStorage.setItem('uniterm:table-columns:v1:' + key, '["id","name","actions-1"]')
  const root = document.body.appendChild(document.createElement('div'))
  const app = createApp(DBQueryEditor, { sessionId: 'test', tableName: 'accounts', primaryKeys: ['id'] })
  app.mount(root)
  try {
    await vi.waitFor(() => {
      expect(root.querySelector('.result-toolbar [data-picker-key]')?.getAttribute('data-picker-key')).toBe(key)
      expect(root.querySelector('[data-required]')?.getAttribute('data-required')).toBe('id')
      expect(root.querySelector('[data-visible-columns]')?.getAttribute('data-visible-columns')).toBe('id,status')
      expect(root.querySelector('[data-actions-visible]')?.getAttribute('data-actions-visible')).toBe('false')
    })

    setColumnVisible(key, 'name', true)
    setColumnVisible(key, 'actions-1', true)
    await nextTick()
    expect(root.querySelector('[data-visible-columns]')?.getAttribute('data-visible-columns')).toBe('id,name,status')
    expect(root.querySelector('[data-actions-visible]')?.getAttribute('data-actions-visible')).toBe('true')
  } finally {
    app.unmount()
    root.remove()
    resetColumns(key)
  }
})
