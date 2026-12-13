// The app's own drop-down (ui/Select) instead of the browser's <select>: in the card's
// "Move card" panel the list opens in the app's style, arrows and typing pick a choice,
// Escape closes only the list, a click on an option keeps the panel open, and the move
// lands where it was asked. No native <select> is left on the page.
import { APP, check, createVerifiedUser, done, launch, uiLogin, watch } from '../lib.mjs'

const email = `select-${Date.now()}@example.com`
const password = 'Password123!'
const { call } = await createVerifiedUser({ email, password, name: 'Сеня Списков' })
const board = await call('POST', '/board/boards', { name: 'Выбор' })
const lists = {}
for (const [position, title] of ['Сделать', 'В работе', 'Готово', 'Backlog'].entries()) {
	lists[title] = await call('POST', `/board/boards/${board._id}/columns`, { title, position })
}
const card = await call('POST', `/board/columns/${lists['Сделать']._id}/task`, { title: 'Переезд', position: 0 })
for (const [position, title] of ['Первая', 'Вторая'].entries()) {
	await call('POST', `/board/columns/${lists['Готово']._id}/task`, { title, position })
}

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 860 } })
await context.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const page = await context.newPage(); watch(page, 'select')
await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)
await page.goto(`${APP}/workspaces/${board._id}?task=${card._id}`)
const dialog = page.getByRole('dialog', { name: /Переезд/ })
await dialog.waitFor()

await dialog.getByRole('button', { name: 'Действия с карточкой' }).click()
await page.getByRole('menuitem', { name: 'Переместить карточку' }).click()
const panel = page.getByRole('dialog', { name: 'Переместить карточку' })
await panel.waitFor()
check('no native select on the page', (await page.locator('select').count()) === 0)

const listField = panel.getByRole('combobox', { name: 'Список' })
check('the list field shows the current list', (await listField.textContent()).includes('Сделать'))

// Keyboard: open with ArrowDown, move, type a letter, Escape closes only the list.
await listField.focus()
await page.keyboard.press('ArrowDown')
const listbox = page.getByRole('listbox', { name: 'Список' })
await listbox.waitFor()
check('the list opens from the keyboard', (await listField.getAttribute('aria-expanded')) === 'true')
check('the current choice is marked', (await listbox.getByRole('option', { name: 'Сделать' }).getAttribute('aria-selected')) === 'true')
await page.keyboard.press('ArrowDown')
check('arrows move the highlight', (await listbox.locator('.is-active').textContent()) === 'В работе')
await page.keyboard.press('b')
check('typing a letter jumps to that option', (await listbox.locator('.is-active').textContent()) === 'Backlog')
await page.keyboard.press('Escape')
await listbox.waitFor({ state: 'detached' })
check('Escape closes only the list', await panel.isVisible())
check('focus goes back to the field', await listField.evaluate((node) => node === document.activeElement))
check('Escape changes nothing', (await listField.textContent()).includes('Сделать'))

// Mouse: a click on an option picks it and keeps the panel open.
await listField.click()
await listbox.getByRole('option', { name: 'Готово' }).click()
await listbox.waitFor({ state: 'detached' })
check('a click picks the option', (await listField.textContent()).includes('Готово'))
check('the panel stays open after a pick', await panel.isVisible())
const positionField = panel.getByRole('combobox', { name: 'Позиция' })
check('the position follows the new list', (await positionField.textContent()).trim() === '3')

// Enter picks; the move lands at the chosen place.
await positionField.click()
await page.keyboard.press('Home')
await page.keyboard.press('Enter')
check('Enter picks the highlighted option', (await positionField.textContent()).trim() === '1')
await panel.getByRole('button', { name: 'Переместить', exact: true }).click()
await panel.waitFor({ state: 'detached' })
await page.waitForTimeout(600)
const columns = await call('GET', `/board/boards/${board._id}/content`)
const done_ = columns.find((column) => column._id === lists['Готово']._id)
check('the card moved to the chosen list and place', done_?.tasks?.[0]?.title === 'Переезд', JSON.stringify(done_?.tasks?.map((task) => task.title)))

await browser.close()
done()
