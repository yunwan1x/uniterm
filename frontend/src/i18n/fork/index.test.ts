import { afterEach, expect, it } from 'vitest'
import { setLocale, t } from '..'
import en from './en.json'
import zhTW from './zh-TW.json'
import deBase from '../locales/de.json'

afterEach(() => setLocale('en'))

it('applies fork overrides, preserves upstream translations, and falls back to the fork English catalog', () => {
  setLocale('zh-TW')
  expect(t('android.floating')).toBe(zhTW['android.floating'])
  expect(t('es.docsTab')).toBe(zhTW['es.docsTab'])

  setLocale('de')
  expect(t('common.cancel')).toBe(deBase['common.cancel'])
  expect(t('android.floating')).toBe(en['android.floating'])
})
