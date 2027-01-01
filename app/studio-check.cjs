const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')

const run = (win, fn, ...args) => win.webContents.executeJavaScript(
  `(${fn.toString()})(...${JSON.stringify(args)})`
)

async function until(label, read) {
  const end = Date.now() + 6000
  do {
    const value = await read()
    if (value) return value
    await delay(40)
  } while (Date.now() < end)
  throw new Error(`Timed out: ${label}`)
}

async function ready(win, file) {
  await until(`${file} loaded`, async () => !win.webContents.isLoadingMainFrame() &&
    win.webContents.getURL().endsWith('/' + file) &&
    await run(win, () => document.readyState === 'complete' && !!window.desk))
}

// A hit test catches sticky footers, clipped controls and overlays that a DOM .click() bypasses.
async function hit(win, selector, scroll = false) {
  return run(win, (selector, scroll) => {
    const el = document.querySelector(selector)
    if (!el || el.disabled || !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return null
    const rect = () => el.getBoundingClientRect()
    const center = () => ({ x: Math.floor(rect().left + rect().width / 2), y: Math.floor(rect().top + rect().height / 2) })
    const visiblePoint = () => {
      const p = center()
      return rect().width && rect().height && el.contains(document.elementFromPoint(p.x, p.y)) ? p : null
    }
    if (scroll && !visiblePoint()) el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
    return visiblePoint()
  }, selector, scroll)
}

function press(win, keyCode) {
  for (const type of ['keyDown', 'keyUp']) win.webContents.sendInputEvent({ type, keyCode })
}
function clickPoint(win, point) {
  for (const type of ['mouseDown', 'mouseUp']) win.webContents.sendInputEvent({ type, ...point, button: 'left', clickCount: 1 })
}

async function click(win, selector) {
  // Open only the disclosures a user needs for this control, from outermost to innermost.
  const closed = () => run(win, s => {
    let detail = document.querySelector(s)?.parentElement?.closest('details:not([open])')
    if (!detail) return null
    while (detail.parentElement?.closest('details:not([open])')) detail = detail.parentElement.closest('details:not([open])')
    const summary = detail.querySelector(':scope > summary')
    if (!summary) throw new Error('Disclosure lacks a summary: ' + s)
    summary.scrollIntoView({ block: 'center', behavior: 'instant' })
    const r = summary.getBoundingClientRect(), x = Math.floor(r.x + r.width / 2), y = Math.floor(r.y + r.height / 2)
    if (!summary.contains(document.elementFromPoint(x, y))) throw new Error('Disclosure is unreachable: ' + s)
    return { x, y, count: document.querySelectorAll('details[open]').length }
  }, selector)
  for (let detail; (detail = await closed());) {
    clickPoint(win, { x: detail.x, y: detail.y })
    await until('opened disclosure for ' + selector, () => run(win, n => document.querySelectorAll('details[open]').length !== n, detail.count))
  }
  clickPoint(win, await until(`reachable ${selector}`, () => hit(win, selector, true)))
}

async function noOverflow(win, label) {
  const sizes = await run(win, () => ({ viewport: document.documentElement.clientWidth,
    width: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) }))
  assert(sizes.width <= sizes.viewport + 1, `${label}: content ${sizes.width}px exceeds viewport ${sizes.viewport}px`)
}

module.exports = async ({ app, panel, overlay, composer }) => {
  const output = path.resolve(__dirname, '../release/ui-preview')
  const pages = ['live', 'overlay', 'appearance']
  const nav = page => `[data-page="${page}"]`
  const anchor = { live: '#room', overlay: '[data-key="forceTop"]', appearance: '[data-key="size"]' }
  const select = async page => {
    await click(panel, nav(page))
    // A control inside a closed disclosure is intentionally collapsed, not an inactive page.
    await until(`${page} active`, () => run(panel, s => {
      let el = document.querySelector(s)
      if (!el) return false
      while (el.parentElement?.closest('details:not([open])')) el = el.parentElement.closest('details:not([open])')
      return el.checkVisibility({ checkVisibilityCSS: true })
    }, anchor[page]))
  }
  let stage = 'startup'
  try {
    await app.whenReady()
    await Promise.all([ready(panel, 'panel.html'), ready(overlay, 'overlay.html'), ready(composer, 'compose.html')])
    panel.show(); panel.focus()
    await until('initial settings IPC', () => run(panel, () => !!document.querySelector('#hotkeyStatus')?.textContent))
    // Observe real main -> renderer IPC, not just the checkbox's native checked property.
    await run(overlay, () => {
      window.studioObserved = { previews: 0 }
      desk.on('state', ({ cfg }) => { window.studioObserved.top = cfg.forceTop })
      desk.on('preview', animated => { if (animated) window.studioObserved.previews++ })
    })
    await fs.mkdir(output, { recursive: true })
    for (const size of ['default', 'minimum']) {
      if (size === 'minimum') {
        stage = 'minimum/resize'
        panel.setSize(462, 490)
        // Windows can round framed window sizes by up to two DIPs on scaled monitors.
        assert(panel.getSize().every((v, i) => Math.abs(v - [462, 490][i]) <= 2), `requested 462 × 490; actual ${panel.getSize().join(' × ')}, configured minimum ${panel.getMinimumSize().join(' × ')}`)
        const [w, h] = panel.getContentSize()
        await until('renderer resized', () => run(panel, (w, h) => Math.abs(innerWidth - w) <= 1 && Math.abs(innerHeight - h) <= 1, w, h))
      }
      for (const page of pages) {
        stage = `${size}/${page}`
        if (size === 'minimum') {
          await run(panel, () => document.querySelector('[role=tab][aria-selected=true]').focus())
          press(panel, page === 'live' ? 'Home' : 'Right')
          await until('keyboard selected ' + page, () => run(panel, expected => document.activeElement.dataset.page === expected && document.activeElement.getAttribute('aria-selected') === 'true', page))
          const widths = await run(panel, () => {
            const active = document.querySelector('.page:not([hidden])')
            for (const disclosure of active.querySelectorAll('details')) disclosure.open = true
            return [active.scrollWidth, active.clientWidth]
          })
          assert(widths[0] <= widths[1] + 1, `${stage}: expanded page widths ${widths}`)
          assert(await hit(panel, '#hide'), stage + ': tray action unreachable')
        } else await select(page)
        await noOverflow(panel, stage)
        if (size === 'default') {
          const image = await until(stage + ': composited frame', async () => {
            await run(panel, () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))))
            try {
              const frame = await panel.webContents.capturePage()
              return !frame.isEmpty() && frame
            } catch (err) {
              if (!/UnknownVizError/.test(err.message)) throw err
              panel.webContents.invalidate()
              return false
            }
          })
          await fs.writeFile(path.join(output, page + '.png'), image.toPNG())
        }
        if (page === 'live') {
          assert(await hit(panel, '#room') && await hit(panel, '#connect'), stage + ': room and connect must be reachable without scrolling')
          await click(panel, '#room')
          press(panel, 'Tab')
          await until('visible keyboard focus', () => run(panel, () => {
            const el = document.activeElement, style = getComputedStyle(el)
            return el !== document.querySelector('#room') && el.matches(':focus-visible') &&
              ((style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== 'none')
          }))
        } else if (page === 'overlay') {
          const top = anchor.overlay
          const was = await run(panel, s => document.querySelector(s).checked, top)
          await click(panel, top)
          await until('always-on-top IPC', () => run(overlay, v => window.studioObserved.top === v, !was))
          await noOverflow(panel, stage + ' expanded')
        } else {
          const range = anchor.appearance
          const old = await run(panel, s => Number(document.querySelector(s).value), range)
          await click(panel, range)
          press(panel, old === 10 ? 'End' : 'Home')
          await until('font size applied to overlay', async () => {
            const value = await run(panel, s => Number(document.querySelector(s).value), range)
            return value !== old && await run(overlay, n => getComputedStyle(document.body).getPropertyValue('--size').trim() === n + 'px', value)
          })
          await noOverflow(panel, stage + ' expanded')
        }
      }
      stage = size + '/preview'
      // Preview may be a shared toolbar action or belong to one page.
      let previewPage
      for (const page of ['appearance', 'overlay', 'live']) {
        await select(page)
        if (await hit(panel, '#preview', true)) { previewPage = page; break }
      }
      assert(previewPage, stage + ': no reachable preview button')
      const before = await run(overlay, () => window.studioObserved.previews)
      await click(panel, '#preview')
      await until('explicit preview IPC and rendered bubble', () => run(overlay, n =>
        window.studioObserved.previews > n && !!document.querySelector('.bubble')?.textContent.trim(), before))
      assert(overlay.isVisible(), 'preview did not show the overlay')
    }
    stage = 'composer'
    composer.show(); composer.focus()
    composer.webContents.send('compose', { room: '12345', account: '离线测试', token: 1, users: [{ name: '示例', uid: '73' }] })
    await until('composer focus and fixture', () => run(composer, () => document.activeElement.id === 'text' && !!document.querySelector('#target option[value="73"]')))
    await noOverflow(composer, stage)
    const status = await run(composer, () => {
      const e = document.querySelector('#status'), r = e.getBoundingClientRect()
      return { w: innerWidth, h: innerHeight, text: e.textContent, visible: e.checkVisibility({ checkVisibilityCSS: true }) &&
        r.width > 0 && r.height > 0 && r.bottom <= innerHeight && r.top >= 0 }
    })
    assert(Math.abs(status.w - 462) <= 2 && Math.abs(status.h - 136) <= 2 && status.text.trim() && status.visible,
      'composer status at 462 × 136: ' + JSON.stringify(status))
    console.log(`Studio check passed. Preview images: ${output}`)
    app.exit(0)
  } catch (error) {
    console.error(`Studio check failed [${stage}]:`, error)
    app.exit(1)
  }
}
