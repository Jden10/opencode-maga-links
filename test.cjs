/**
 * Проверка плагина maga-links без графического интерфейса.
 *
 * Загружает настоящий `gui-experimental.cjs` с подставным модулем
 * `@opencode/plugin/gui` и подставным контекстом окна, затем проверяет разбор
 * ссылок и показ пути в Проводнике.
 *
 * Запуск из папки плагина: node test.cjs
 */

const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")

// Временная папка с файлами: тест не зависит от структуры проекта.
const root = fs.mkdtempSync(path.join(os.tmpdir(), "maga-links-"))
const bundle = path.join(__dirname, "gui-experimental.cjs")
const code = fs.readFileSync(bundle, "utf8")

const calls = []
const copied = []
let handler

const fakeGui = {
  Plugin: { define: (definition) => definition },
  LinkHandler: Symbol("LinkHandler"),
}

function fakeRequire(name) {
  if (name === "@opencode/plugin/gui") return fakeGui
  return require(name)
}

const module_ = { exports: {} }
Function("require", "module", "exports", code)(fakeRequire, module_, module_.exports)

const definition = module_.exports.default
const failures = []

function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  console.log((ok ? "ok   " : "FAIL ") + label + (ok ? "" : ` — получили ${JSON.stringify(actual)}, ждали ${JSON.stringify(expected)}`))
  if (!ok) failures.push(label)
}

const windowCtx = {
  signal: new AbortController().signal,
  log: { write: () => {} },
  system: { copy: async (target) => copied.push(target) },
  desktop: {
    reveal: async (target) => {
      calls.push(["reveal", target])
      return true
    },
    launch: async (target) => {
      calls.push(["launch", target])
    },
  },
  add: (token, item) => {
    handler = item
  },
}

const logs = []
definition.main({ log: { write: (level, message) => logs.push([level, message]) } })
definition.setup(windowCtx)

const folder = path.join(root, "Документы")
const spacedFolder = path.join(root, "Учебные материалы", "Отчётность")
fs.mkdirSync(folder, { recursive: true })
fs.mkdirSync(spacedFolder, { recursive: true })
const documents = path.join(folder, "Шаблон_отчёта.pptx")
const spacedFile = path.join(spacedFolder, "Отчёт 1.docx")
fs.writeFileSync(documents, "demo")
fs.writeFileSync(spacedFile, "demo")

const toUrl = (target) =>
  "file:///" + target.replace(/\\/g, "/").split("/").map(encodeURIComponent).join("/").replace(/^%2F/, "")
const forward = documents.replace(/\\/g, "/")

check("default export — Plugin.define", typeof definition, "object")
check("есть setup", typeof definition.setup, "function")
check("есть main", typeof definition.main, "function")
check("main пишет в журнал", logs, [["info", "[maga-links] GUI загружена"]])
check("обработчик зарегистрирован", typeof handler, "object")
check("приоритет", handler.priority, 100)

check("path в прямых слешах", handler.match({ href: forward }), true)
check("path в обратных слешах", handler.match({ href: documents }), true)
check("file:// с percent-кодировкой", handler.match({ href: toUrl(documents) }), true)
check("path в угловых скобках", handler.match({ href: `<${documents}>` }), true)
check("папка со слешем на конце", handler.match({ href: folder.replace(/\\/g, "/") + "/" }), true)
check("папка с пробелами и кириллицей", handler.match({ href: spacedFolder.replace(/\\/g, "/") + "/" }), true)
check("папка в угловых скобках", handler.match({ href: `<${spacedFolder.replace(/\\/g, "/")}/>` }), true)
check("файл с пробелами", handler.match({ href: spacedFile.replace(/\\/g, "/") }), true)
check("file:// с пробелами и кириллицей", handler.match({ href: toUrl(spacedFile) }), true)
check("якорь строки отбрасывается", handler.match({ href: forward + "#L1-L5" }), true)
check("посторонний формат", handler.match({ href: "https://example.com/файл.docx" }), false)
check("exe не документ", handler.match({ href: forward.replace(/\.pptx$/, ".exe") }), false)
check("папка без слеша не ссылка", handler.match({ href: folder.replace(/\\/g, "/") }), false)
check("относительный путь не ссылка", handler.match({ href: "Выполненные задания/" }), false)

check("exists у документа", handler.exists({ href: forward }), true)
check("exists у папки", handler.exists({ href: folder.replace(/\\/g, "/") + "/" }), true)
check("exists у посторонней ссылки", handler.exists({ href: "https://example.com" }), false)

;(async () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

  calls.length = 0
  handler.open({ href: forward })
  await settle()
  check("клик по файлу — reveal", calls, [["reveal", documents]])

  calls.length = 0
  handler.open({ href: spacedFolder.replace(/\\/g, "/") + "/" })
  await settle()
  check("клик по папке — launch", calls, [["launch", spacedFolder]])

  // Проводник не смог показать файл: путь попадает в буфер обмена.
  const failing = {
    ...windowCtx,
    desktop: {
      reveal: async () => false,
      launch: async () => {},
    },
  }

  copied.length = 0
  definition.setup(failing)
  handler.open({ href: forward })
  await settle()
  check("reveal вернул false — путь скопирован", copied, [documents])

  // Папку открыть не удалось: тоже копируем путь.
  copied.length = 0
  definition.setup({
    ...windowCtx,
    desktop: {
      reveal: async () => true,
      launch: async () => {
        throw new Error("нет Проводника")
      },
    },
  })
  handler.open({ href: folder.replace(/\\/g, "/") + "/" })
  await settle()
  check("launch упал — путь скопирован", copied, [folder + path.sep])

  // Веб-версия без desktop: ссылка остаётся, путь копируется.
  copied.length = 0
  definition.setup({ ...windowCtx, desktop: undefined })
  handler.open({ href: forward })
  await settle()
  check("без desktop — путь скопирован", copied, [documents])

  console.log(failures.length === 0 ? "\nВсе проверки пройдены." : `\nПровалено: ${failures.length}`)
  fs.rmSync(root, { recursive: true, force: true })
  process.exitCode = failures.length === 0 ? 0 : 1
})()
