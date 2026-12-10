// Search (Ctrl/⌘+K) finds cards on every board: picking one from another board opens that
// board with the card, and picking a second card while one is open switches to it.
import { APP, check, createVerifiedUser, done, launch, uiLogin, watch } from '../lib.mjs'

const email = `finder-${Date.now()}@example.com`
const password = 'Password123!'
const { call } = await createVerifiedUser({ email, password, name: 'Финн Искатель' })
const home = await call('POST', '/board/boards', { name: 'Домашние дела' })
const work = await call('POST', '/board/boards', { name: 'Рабочий проект' })
const homeList = await call('POST', `/board/boards/${home._id}/columns`, { title: 'Список', position: 0 })
const workList = await call('POST', `/board/boards/${work._id}/columns`, { title: 'В работе', position: 0 })
await call('POST', `/board/columns/${homeList._id}/task`, { title: 'Купить продукты' })
const invoice = await call('POST', `/board/columns/${workList._id}/task`, { title: 'Отправить счёт клиенту' })
const report = await call('POST', `/board/columns/${workList._id}/task`, { title: 'Квартальный отчёт' })

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await context.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const page = await context.newPage(); watch(page, 'finder')
await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)
await page.goto(`${APP}/workspaces/${home._id}`)
await page.getByText('Купить продукты').waitFor()

const search = async (text) => {
	await page.keyboard.press('ControlOrMeta+k')
	const input = page.getByRole('combobox', { name: 'Найти доску, карточку или страницу' })
	await input.waitFor()
	await input.fill(text)
	return input
}

const input = await search('счёт')
const option = page.getByRole('option', { name: /Отправить счёт клиенту/ })
await option.waitFor()
check('the card from another board is listed under Cards', await page.getByText('Карточки', { exact: true }).isVisible())
check('the result says where the card is', (await option.innerText()).includes('Рабочий проект · В работе'))
await input.press('Enter')
await page.waitForURL(new RegExp(`/workspaces/${work._id}`))
const cardDialog = page.getByRole('dialog').filter({ has: page.locator(`text=${invoice.title}`) })
await cardDialog.first().waitFor({ timeout: 10000 })
check('Enter opens that board with the card', page.url().includes(work._id))

await search('отчёт')
await page.getByRole('option', { name: /Квартальный отчёт/ }).click()
await page.getByRole('dialog').filter({ has: page.locator(`text=${report.title}`) }).first().waitFor({ timeout: 10000 })
check('picking another card while one is open switches to it', true)

await browser.close()
done()
