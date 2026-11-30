import type { Locale } from '../../types/settings'
import zhCN from './zh-CN.json'
import zhTW from './zh-TW.json'
import en from './en.json'
import ja from './ja.json'
import ko from './ko.json'
import de from './de.json'
import es from './es.json'
import fr from './fr.json'
import ru from './ru.json'
import pt from './pt.json'
import vi from './vi.json'

// Fork keys and wording overrides are maintained here so upstream locale files
// can be merged without carrying those edits through every upstream update.
export const forkMessages: Record<Locale, Record<string, string>> = {
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  en,
  ja,
  ko,
  de,
  es,
  fr,
  ru,
  pt,
  vi,
}
