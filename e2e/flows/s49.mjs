// Dependency map: the board menu opens a map of "waits for" chains. Cards sit after the
// cards they wait for, a card holding up several open cards is named as a bottleneck,
// pointing at a card lights its chain, and clicking opens the card. A board without
// links says how to add them.
import { APP, check, createVerifiedUser, done, launch, SHOTS, uiLogin, watch } from '../lib.mjs'

const stamp = Date.now()
const email = `map-${stamp}@example.com`
const password = 'Password123!'
const me = await createVerifiedUser({ email, password, name: 'Карта Связей' })
const board = await me.call('POST', '/board/boards', { name: 'Релиз' })
const todo = await me.call('POST', `/board/boards/${board._id}/columns`, { title: 'Сделать', position: 0 })
await me.call('POST', `/board/boards/${board._id}/columns`, { title: 'В работе', position: 1 })
const finishedList = await me.call('POST', `/board/boards/${board._id}/columns`, { title: 'Готово', position: 2 })
const card = (title, column = todo) => me.call('POST', `/board/columns/${column._id}/task`, { title, position: 0 })
const design = await card('Макеты')
const api = await card('API платежей')
const app = await card('Экран оплаты')
const copy = await card('Тексты')
const legal = await card('Юристы', finishedList)
const launchCard = await card('Запуск')
await card('Без связей')
const wait = (task, blockers) => me.call('PATCH', `/board/tasks/${task._id}`, { blockedBy: blockers.map((item) => item._id) })
await wait(api, [design])
await wait(app, [api])
await wait(copy, [design, legal])
await wait(launchCard, [app, copy])

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1360, height: 900 } })
await context.addInitScript(() => { localStorage.setItem('kanban-language', 'ru') })
const page = await context.newPage(); watch(page, 'map')
await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)
await page.goto(`${APP}/workspaces/${board._id}`)
await page.getByText('Макеты').first().waitFor()

await page.getByRole('button', { name: 'Меню доски' }).click()
await page.getByRole('button', { name: /Карта зависимостей/ }).click()
const dialog = page.getByRole('dialog', { name: 'Карта зависимостей' })
await dialog.waitFor()
const nodes = dialog.locator('.dep-node')
check('linked cards are on the map, others are not', (await nodes.count()) === 6 && !(await dialog.locator('.dep-node', { hasText: 'Без связей' }).count()))
const x = async (title) => (await dialog.locator('.dep-node', { hasText: title }).boundingBox()).x
check('a card sits after the cards it waits for', await x('Макеты') < await x('API платежей') && await x('API платежей') < await x('Экран оплаты') && await x('Экран оплаты') < await x('Запуск'))
check('the summary counts links and waiting cards', /6 связей/.test(await dialog.locator('.dep-map__summary').textContent()) && /4 карточки ждут/.test(await dialog.locator('.dep-map__summary').textContent()))
check('the longest chain is named', (await dialog.locator('.dep-map__summary').textContent()).includes('Самая длинная цепочка: 4 шага'))
check('the bottleneck is named', (await dialog.locator('.dep-bottleneck').first().textContent()).includes('Макеты') && (await dialog.locator('.dep-bottleneck').first().textContent()).includes('держит 4'))
check('a finished card is shown as done', await dialog.locator('.dep-node--done', { hasText: 'Юристы' }).isVisible())
check('cards are described for screen readers', /Ждёт «Макеты», «Юристы»/.test(await dialog.locator('.dep-node', { hasText: 'Тексты' }).getAttribute('aria-label')))

// Pointing at a card lights its chain and dims the rest.
await dialog.locator('.dep-node', { hasText: 'API платежей' }).hover()
await page.waitForTimeout(200)
check('its chain is lit', await dialog.locator('.dep-node.is-lit', { hasText: 'Запуск' }).count() === 1 && await dialog.locator('.dep-node.is-lit', { hasText: 'Макеты' }).count() === 1)
check('the rest is dimmed', await dialog.locator('.dep-node.is-dim', { hasText: 'Юристы' }).count() === 1)
await page.screenshot({ path: `${SHOTS}s49-map.png` })

// Keyboard: a card can be focused and opened.
await dialog.locator('.dep-node', { hasText: 'Экран оплаты' }).focus()
await page.keyboard.press('Enter')
await page.waitForURL(new RegExp(`task=${app._id}`))
check('opening a card from the map', !(await dialog.isVisible()))

// A board without links explains how to add them.
const empty = await me.call('POST', '/board/boards', { name: 'Пусто' })
await page.goto(`${APP}/workspaces/${empty._id}`)
await page.getByRole('button', { name: 'Меню доски' }).click()
await page.getByRole('button', { name: /Карта зависимостей/ }).click()
check('an empty map says how to link cards', await page.getByRole('dialog', { name: 'Карта зависимостей' }).getByText('На доске пока нет связей').isVisible())

// Phones: the map scrolls inside its frame; the page does not.
const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
await mobileContext.addInitScript(() => { localStorage.setItem('kanban-language', 'ru') })
const mobile = await mobileContext.newPage(); watch(mobile, 'map-phone')
await mobile.goto(`${APP}/login`)
await uiLogin(mobile, email, password)
await mobile.waitForURL(/\/workspaces/)
await mobile.goto(`${APP}/workspaces/${board._id}`)
await mobile.getByText('Макеты').first().waitFor()
await mobile.getByRole('button', { name: 'Меню доски' }).tap()
await mobile.getByRole('button', { name: /Карта зависимостей/ }).tap()
await mobile.getByRole('dialog', { name: 'Карта зависимостей' }).locator('.dep-node').first().waitFor()
check('the phone page does not scroll sideways', (await mobile.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0)
check('the map scrolls in its frame', await mobile.locator('.dep-map__scroll').evaluate((node) => node.scrollWidth > node.clientWidth))
await mobile.screenshot({ path: `${SHOTS}s49-phone.png` })

await browser.close()
done()
