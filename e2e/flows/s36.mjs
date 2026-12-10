// A list card limit: an admin sets it from the list menu, the count shows "cards/limit"
// and turns red once the list holds more, and removing the limit brings back the plain count.
import { APP, check, createVerifiedUser, done, launch, SHOTS, uiLogin, watch } from '../lib.mjs'

const email = `limiter-${Date.now()}@example.com`
const password = 'Password123!'
const { call } = await createVerifiedUser({ email, password, name: 'Лев Лимитов' })
const board = await call('POST', '/board/boards', { name: 'Поток' })
const doing = await call('POST', `/board/boards/${board._id}/columns`, { title: 'В работе', position: 0 })
for (const title of ['Макет', 'Тексты', 'Вёрстка']) await call('POST', `/board/columns/${doing._id}/task`, { title })

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await context.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const page = await context.newPage(); watch(page, 'limiter')
await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)
await page.goto(`${APP}/workspaces/${board._id}`)
const column = page.locator(`[data-column-id="${doing._id}"]`)
const count = column.locator('.bc-column__count')
await count.waitFor()
check('without a limit the list shows a plain count', (await count.innerText()).trim() === '3')

await column.getByRole('button', { name: 'Действия со списком «В работе»' }).click()
await page.getByRole('button', { name: 'Лимит карточек' }).click()
await page.getByLabel('Больше всего карточек в списке').fill('2')
await page.getByRole('button', { name: 'Сохранить лимит' }).click()
await page.waitForFunction((id) => document.querySelector(`[data-column-id="${id}"] .bc-column__count`)?.textContent === '3/2', doing._id)
check('the count shows cards out of the limit', (await count.innerText()).trim() === '3/2')
check('a list over its limit is marked', await count.evaluate((element) => element.classList.contains('is-over')))
check('the count reads out the overflow', (await count.getAttribute('aria-label')) === 'Карточек: 3 из 2, сверх лимита')
await page.screenshot({ path: `${SHOTS}s36-over-limit.png`, clip: { x: 0, y: 60, width: 720, height: 420 } })

const saved = await call('GET', `/board/boards/${board._id}/content`)
check('the limit is saved', (saved.columns || saved).find?.((item) => item._id === doing._id)?.wipLimit === 2)

const extra = await call('POST', `/board/columns/${doing._id}/task`, { title: 'Ещё одна' })
await page.waitForFunction((id) => document.querySelector(`[data-column-id="${id}"] .bc-column__count`)?.textContent === '4/2', doing._id)
check('a full list still takes new cards', Boolean(extra?._id) && (await count.innerText()).trim() === '4/2')

await column.getByRole('button', { name: 'Действия со списком «В работе»' }).click()
await page.getByRole('button', { name: 'Лимит карточек: 2' }).click()
await page.getByRole('button', { name: 'Убрать лимит' }).click()
await page.waitForFunction((id) => !document.querySelector(`[data-column-id="${id}"] .bc-column__count`)?.textContent.includes('/'), doing._id)
check('removing the limit brings back the plain count', !(await count.innerText()).includes('/'))

await browser.close()
done()
