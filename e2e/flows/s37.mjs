// The board's time report: board menu → Time tracked shows the total, each person and
// the cards that took the most for this week; a card in it opens on the board.
import { APP, check, choose, createVerifiedUser, done, launch, SHOTS, uiLogin, watch } from '../lib.mjs'

const email = `tracker-${Date.now()}@example.com`
const password = 'Password123!'
const { call } = await createVerifiedUser({ email, password, name: 'Тимур Таймеров' })
const board = await call('POST', '/board/boards', { name: 'Сайт' })
const list = await call('POST', `/board/boards/${board._id}/columns`, { title: 'В работе', position: 0 })
const design = await call('POST', `/board/columns/${list._id}/task`, { title: 'Дизайн главной' })
const texts = await call('POST', `/board/columns/${list._id}/task`, { title: 'Тексты' })
await call('PATCH', `/board/tasks/${design._id}`, { estimateMinutes: 180 })
await call('POST', `/board/tasks/${design._id}/time`, { minutes: 90 })
await call('POST', `/board/tasks/${design._id}/time`, { minutes: 30 })
await call('POST', `/board/tasks/${texts._id}/time`, { minutes: 45 })

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await context.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const page = await context.newPage(); watch(page, 'tracker')
await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)
await page.goto(`${APP}/workspaces/${board._id}`)
await page.getByText('Дизайн главной').waitFor()

await page.getByRole('button', { name: 'Меню доски' }).click()
await page.getByRole('button', { name: /Затраченное время/ }).click()
const dialog = page.getByRole('dialog', { name: 'Затраченное время на этой доске' })
await dialog.waitFor()
await dialog.locator('.tr-total__value').waitFor()
check('the report adds up this week', (await dialog.locator('.tr-total__value').innerText()).trim() === '2 ч 45 мин', await dialog.locator('.tr-total__value').innerText())
check('it lists the person who tracked it', await dialog.getByText('Тимур Таймеров').isVisible())
const rows = await dialog.locator('.tr-row--card .tr-row__name').allInnerTexts()
check('a card shows its estimate', (await dialog.locator('.tr-row__estimate').first().innerText()).trim() === 'из 3 ч')
check('cards come biggest first', rows.join('|') === 'Дизайн главной|Тексты', rows.join('|'))
await page.screenshot({ path: `${SHOTS}s37-time-report.png` })

await choose(page, dialog.getByRole('combobox', { name: 'Период' }), 'lastWeek')
await dialog.getByText('За этот период время не записано').waitFor()
check('an empty period says so', true)

await choose(page, dialog.getByRole('combobox', { name: 'Период' }), 'week')
await dialog.getByRole('button', { name: /Тексты/ }).click()
await page.getByRole('dialog').filter({ has: page.locator('text=Тексты') }).first().waitFor()
check('a card in the report opens on the board', !(await dialog.isVisible()))

await browser.close()
done()
