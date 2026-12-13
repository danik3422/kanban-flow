// Changing many cards at once on the board: Ctrl + click, X or "Select cards" picks
// them, a bar takes the dock's place and adds a person, moves, sets a date or archives
// them all; a card the server refuses is put back and the message says how many went
// through. The table uses the same bar.
import { APP, check, createVerifiedUser, done, launch, SHOTS, uiLogin, watch } from '../lib.mjs'

const email = `bulk-${Date.now()}@example.com`
const password = 'Password123!'
const { call, id } = await createVerifiedUser({ email, password, name: 'Ира Пакетова' })
const board = await call('POST', '/board/boards', { name: 'Релиз' })
const todo = await call('POST', `/board/boards/${board._id}/columns`, { title: 'Сделать', position: 0 })
const doing = await call('POST', `/board/boards/${board._id}/columns`, { title: 'В работе', position: 1 })
await call('POST', `/board/boards/${board._id}/columns`, { title: 'Готово', position: 2 })
const cards = []
for (const [index, title] of ['Тексты', 'Иконки', 'Скриншоты', 'Видео'].entries()) {
	cards.push(await call('POST', `/board/columns/${todo._id}/task`, { title, position: index }))
}
const [texts, icons, shots, video] = cards
const content = async () => {
	const data = await call('GET', `/board/boards/${board._id}/content`)
	return (data.columns || data).flatMap((column) => column.tasks.map((task) => ({ ...task, column: column._id })))
}
const saved = async (card) => (await content()).find((task) => task._id === card._id)

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await context.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const page = await context.newPage(); watch(page, 'bulk')
await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)
await page.goto(`${APP}/workspaces/${board._id}`)

const tile = (task) => page.locator(`.bc-board [data-task-id="${task._id}"]`)
const bar = page.getByRole('region', { name: /^Выбрано \d+$/ })
await tile(texts).waitFor()

// Ctrl + click selects instead of opening; X on the focused card adds another.
await tile(texts).click({ modifiers: ['ControlOrMeta'] })
check('Ctrl + click does not open the card', !(await page.getByRole('dialog', { name: /Тексты/ }).isVisible()))
check('the card shows it is selected', /is-selected/.test(await tile(texts).getAttribute('class')))
await bar.waitFor()
check('the bar replaces the dock', !(await page.locator('.bd').isVisible()))
await tile(icons).locator('.ct-open').focus()
await page.keyboard.press('x')
await bar.getByText('Выбрано 2').waitFor()
check('X selects the focused card', true)
check('the title says it is selected', await tile(icons).locator('.ct-open').getAttribute('aria-pressed') === 'true')
// While selecting, a plain click selects too.
await tile(shots).click()
await bar.getByText('Выбрано 3').waitFor()
check('a plain click selects while selecting', !(await page.getByRole('dialog', { name: /Скриншоты/ }).isVisible()))
await page.screenshot({ path: `${SHOTS}s43-selected.png` })

// Add me to all three: the people panel, not the browser's own list.
await bar.getByRole('button', { name: 'Люди' }).click()
const peoplePanel = page.getByRole('dialog', { name: 'Люди' })
await peoplePanel.getByRole('button', { name: /Ира Пакетова/ }).click()
await page.getByText(/добавлено в 3 карточки/).waitFor()
check('the person now shows as on every card', await peoplePanel.getByRole('button', { name: /Ира Пакетова/ }).getAttribute('aria-pressed') === 'true')
await page.keyboard.press('Escape')
await peoplePanel.waitFor({ state: 'hidden' })
check('a person is added to every selected card', (await Promise.all([texts, icons, shots].map(saved))).every((task) => task.assignees.some((person) => String(person._id || person) === String(id))))
check('the unselected card is left alone', (await saved(video)).assignees.length === 0)

// Move them; one is refused by the server and goes back.
await page.route(`**/api/board/tasks/${icons._id}`, (route) => (route.request().method() === 'PATCH'
	? route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ message: 'This list is full' }) })
	: route.fallback()))
await bar.getByRole('button', { name: 'Перенести' }).click()
await page.getByRole('dialog', { name: 'Перенести в список…' }).getByRole('button', { name: /В работе/ }).click()
await page.getByText('Сделано для 2 из 3 карточек').waitFor()
check('the message says how many went through', true)
await page.unroute(`**/api/board/tasks/${icons._id}`)
check('the moved cards are saved in the new list', (await saved(texts)).column === doing._id && (await saved(shots)).column === doing._id)
await page.locator(`.bc-column[data-column-id="${todo._id}"] [data-task-id="${icons._id}"]`).waitFor()
check('the refused card is back in its list', (await saved(icons)).column === todo._id)
check('the selection stays for the next action', /Выбрано 3/.test(await bar.textContent()))

// Complete all three, then the same button takes the mark off again.
await bar.getByRole('button', { name: 'Отметить выполненными' }).click()
await page.getByText(/3 карточки выполнены/).waitFor()
check('all selected cards are complete', (await Promise.all([texts, icons, shots].map(saved))).every((task) => task.completed))
await bar.getByRole('button', { name: 'Снять отметку' }).click()
await page.getByText(/3 карточки возвращены в работу/).waitFor()
check('the button reopens them once all are complete', (await Promise.all([texts, icons, shots].map(saved))).every((task) => !task.completed))
await bar.getByRole('button', { name: 'Отметить выполненными' }).waitFor()
check('then it offers to complete them again', true)

// A due date for all, then archive them.
await bar.getByRole('button', { name: 'Срок' }).click()
const duePanel = page.getByRole('dialog', { name: 'Задать срок' })
await duePanel.getByLabel('Задать срок').fill('2030-05-20')
check('the chosen day shows in words', /20 мая 2030/.test(await duePanel.locator('.ui-date__text').textContent()))
await duePanel.getByRole('button', { name: 'Сохранить' }).click()
await page.getByText(/3 карточки обновлены/).waitFor()
check('the due date is set on all', (await Promise.all([texts, icons, shots].map(saved))).every((task) => task.dueDate?.startsWith('2030-05-20')))
await bar.getByRole('button', { name: 'В архив' }).click()
await page.getByText('3 карточки убраны в архив').waitFor()
await bar.waitFor({ state: 'hidden' }).catch(() => {})
const left = await content()
check('the archived cards leave the board', !left.some((task) => [texts, icons, shots].some((card) => card._id === task._id)))
check('the dock comes back once nothing is selected', await page.locator('.bd').isVisible())

// "Undo" in the message brings all three back.
await page.locator('[data-sonner-toast]').filter({ hasText: '3 карточки убраны в архив' }).getByRole('button', { name: 'Отменить' }).click()
await page.getByText('3 карточки снова на доске').waitFor()
await tile(texts).waitFor()
check('undo brings the archived cards back', (await content()).filter((task) => [texts, icons, shots].some((card) => card._id === task._id)).length === 3)

// Archive them again, then bring two back together from the board's archive.
for (const card of [texts, icons, shots]) await tile(card).click({ modifiers: ['ControlOrMeta'] })
await bar.getByText('Выбрано 3').waitFor()
await bar.getByRole('button', { name: 'В архив' }).click()
await tile(texts).waitFor({ state: 'detached' })
await page.getByRole('button', { name: 'Меню доски' }).click()
await page.getByRole('button', { name: 'Архив', exact: true }).click()
const archiveDialog = page.getByRole('dialog', { name: 'Архив' })
await archiveDialog.getByLabel('Выбрать «Тексты»').check()
await archiveDialog.getByLabel('Выбрать «Иконки»').check()
await archiveDialog.getByRole('button', { name: 'Вернуть (2)' }).click()
await page.getByText('2 карточки снова на доске').waitFor()
await tile(texts).waitFor()
await tile(icons).waitFor()
check('two picked cards come back from the archive at once', !(await tile(shots).isVisible()))
await page.screenshot({ path: `${SHOTS}s43-archive.png` })
await archiveDialog.getByLabel('Выбрать все').check()
await archiveDialog.getByRole('button', { name: 'Вернуть (1)' }).click()
await tile(shots).waitFor()
check('"Select all" brings back the rest', true)
await page.keyboard.press('Escape')
await archiveDialog.waitFor({ state: 'hidden' })

// "Select cards" in the board menu, then Esc stops.
await page.getByRole('button', { name: 'Меню доски' }).click()
await page.getByRole('button', { name: /Выбрать карточки/ }).click()
await page.getByText('Нажимайте на карточки, чтобы выбрать их, затем выберите действие').waitFor()
check('the menu starts selecting', true)
await page.keyboard.press('Escape')
await page.getByText('Нажимайте на карточки', { exact: false }).waitFor({ state: 'hidden' })
check('Esc stops selecting', await page.locator('.bd').isVisible())
await tile(video).click()
const opened = page.getByRole('dialog', { name: /Видео/ })
await opened.waitFor()
check('after that a click opens the card again', true)
await page.keyboard.press('Escape')
await opened.waitFor({ state: 'hidden' })

// The table: tick a card and use the same bar.
await page.keyboard.press('g')
await page.keyboard.press('t')
await page.locator('.bt-table').waitFor()
await page.getByLabel('Выбрать «Видео»').check()
const tableBar = page.getByRole('region', { name: 'Выбрано 1' })
await tableBar.getByRole('button', { name: 'Люди' }).click()
await page.getByRole('dialog', { name: 'Люди' }).getByRole('button', { name: /Ира Пакетова/ }).click()
await page.getByText(/добавлено в 1 карточку/).waitFor()
check('the table bar adds a person too', (await saved(video)).assignees.length === 1)
await page.screenshot({ path: `${SHOTS}s43-table.png` })

// Phone: the menu starts selecting, a tap selects, the bar sits at the bottom.
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, storageState: await context.storageState() })
await phone.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const mobile = await phone.newPage(); watch(mobile, 'bulk-phone')
await mobile.goto(`${APP}/workspaces/${board._id}`)
await mobile.getByRole('button', { name: 'Меню доски' }).click()
await mobile.getByRole('button', { name: /Выбрать карточки/ }).click()
await mobile.locator(`.bc-board [data-task-id="${video._id}"]`).tap()
const phoneBar = mobile.getByRole('region', { name: 'Выбрано 1' })
await phoneBar.waitFor()
const box = await phoneBar.boundingBox()
check('on a phone the bar fits the screen', box && box.x >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844)
// The due date sheet: a field in words, nothing wider than the screen.
await phoneBar.getByRole('button', { name: 'Срок' }).click()
const sheet = mobile.getByRole('dialog', { name: 'Задать срок' })
await sheet.waitFor()
check('the empty day field says what to do', (await sheet.locator('.ui-date__text').textContent()) === 'Выберите день')
const sideways = await sheet.locator('.ui-modal__body').evaluate((body) => body.scrollWidth - body.clientWidth)
check('the sheet does not scroll sideways', sideways <= 0, String(sideways))
await mobile.screenshot({ path: `${SHOTS}s43-phone-due.png` })
await mobile.screenshot({ path: `${SHOTS}s43-phone.png` })

await browser.close()
done()
