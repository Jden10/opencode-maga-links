/**
 * maga-links — GUI-часть плагина OpenCode.
 *
 * Что делает: абсолютный путь к документу проекта (DOCX, PPTX, XLSX, PDF)
 * или к папке с завершающим слешем в ответе агента становится кликабельной
 * ссылкой. Клик по файлу открывает Проводник с выделенным файлом, клик
 * по папке — саму папку.
 *
 * Как устроено: `setup` работает в каждом окне Desktop и регистрирует
 * `LinkHandler` с приоритетом 100 — он перекрывает встроенный обработчик,
 * который открывает файл во встроенном просмотрщике. Показ в Проводнике
 * делает API окна `ctx.desktop` (`reveal` для файла, `launch` для папки):
 * отдельный код в главном процессе не нужен. Если показать не удалось,
 * путь копируется в буфер обмена.
 *
 * Файл написан вручную в формате CommonJS — сборка Vite не требуется.
 * Модуль `@opencode/plugin/gui` предоставляет само приложение.
 */

const { LinkHandler, Plugin } = require("@opencode/plugin/gui")

/** Расширения документов, для которых клик открывает Проводник. */
const DOCUMENT = /\.(?:docx?|pptx?|xlsx?|pdf)$/i

/** Схема с протоколом (`http:`, `mailto:`, `file:`), но не буква диска `C:`. */
const SCHEME = /^[a-z][a-z\d+.-]*:/i
const DRIVE = /^[a-z]:[\\/]/i

/**
 * Приводит ссылку к абсолютному пути Windows.
 *
 * Понимает и `file:///C:/...`, и `C:/...`, и путь с пробелами или кириллицей
 * в percent-кодировке. Возвращает `undefined`, если ссылка — не локальный
 * документ и не папка: такие ссылки обрабатывает приложение.
 *
 * @param href Ссылка из сообщения (markdown, автоссылка или `file://`).
 * @returns Абсолютный путь Windows или `undefined`.
 */
function localPath(href) {
  if (typeof href !== "string") return undefined

  let value = href.trim()
  if (!value || value.startsWith("#") || value.startsWith("?")) return undefined

  // В markdown путь с пробелами пишут в угловых скобках: [текст](<C:/...>).
  if (value.startsWith("<") && value.endsWith(">")) value = value.slice(1, -1)

  // Якорь строки или параметры к пути не относятся.
  const cut = value.search(/[?#]/)
  if (cut >= 0) value = value.slice(0, cut)

  if (/^file:/i.test(value)) {
    try {
      value = new URL(value).pathname
    } catch {
      return undefined
    }
  } else if (SCHEME.test(value) && !DRIVE.test(value)) {
    return undefined
  }

  try {
    value = decodeURIComponent(value)
  } catch {
    // Неразборчивая percent-кодировка: пробуем как есть.
  }

  // `file:///C:/...` даёт `/C:/...` — убираем ведущий слеш.
  if (/^\/[a-z]:[\\/]/i.test(value)) value = value.slice(1)

  const folder = /[\\/]$/.test(value)
  value = value.replace(/\//g, "\\")

  if (!/^[a-z]:\\/i.test(value)) return undefined
  if (!folder && !DOCUMENT.test(value)) return undefined

  return value
}

/**
 * Показывает путь в Проводнике.
 *
 * Файл — с выделением в его папке (`reveal`), папку — открывая её саму
 * (`launch`). При неудаче путь копируется в буфер обмена, чтобы его можно
 * было вставить в адресную строку Проводника.
 *
 * @param ctx Контекст окна.
 * @param path Абсолютный путь.
 */
function show(ctx, path) {
  const desktop = ctx.desktop

  if (!desktop) {
    void ctx.system.copy(path)
    return
  }

  const folder = /\\$/.test(path)

  // Проводник Windows надёжнее открывает папку без завершающего слеша.
  // Корень диска (`C:\`) оставляем как есть.
  let target = path
  if (folder) {
    target = path.replace(/\\+$/, "")
    if (/^[a-z]:$/i.test(target)) target += "\\"
  }

  let done
  try {
    done = folder ? desktop.launch(target).then(() => true) : desktop.reveal(target)
  } catch {
    void ctx.system.copy(path)
    return
  }

  void done.then(
    (shown) => {
      if (!shown) void ctx.system.copy(path)
    },
    () => void ctx.system.copy(path),
  )
}

/** Окно: клики по локальным документам и папкам открывают Проводник. */
function setup(ctx) {
  ctx.add(LinkHandler, {
    priority: 100,

    match: (link) => localPath(link.href) !== undefined,

    // Существование проверяет агент перед тем, как дать ссылку; здесь важно,
    // чтобы ссылка вообще стала кликабельной.
    exists: (link) => localPath(link.href) !== undefined,

    open: (link) => {
      const path = localPath(link.href)
      if (path) show(ctx, path)
    },
  })
}

/**
 * Главный процесс: отметка в журнале Desktop, что GUI-часть загружена.
 * Помогает при разборе проблем со ссылками.
 */
function main(ctx) {
  ctx.log.write("info", "[maga-links] GUI загружена")
}

const definition = Plugin.define({ setup, main })

Object.defineProperty(exports, "__esModule", { value: true })
exports.default = definition
