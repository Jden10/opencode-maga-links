import { Plugin } from "@opencode/plugin"

/**
 * Минимальная серверная часть плагина «maga-links».
 *
 * OpenCode Desktop отдаёт GUI-часть плагина через свой фоновый сервер, поэтому
 * пакету нужен активный серверный плагин; иначе `gui-experimental.cjs` не
 * загрузится. Эта часть не добавляет ни инструментов, ни хуков, ни агентов:
 * вся работа плагина — в окне и в главном процессе Electron.
 */
export default Plugin.define({
  id: "maga-links",
  setup() {},
})
