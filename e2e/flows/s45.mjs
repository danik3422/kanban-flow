// Links in a card description: the app's own field opens under the toolbar (no browser
// prompt), wraps selected text, inserts a bare address when nothing is selected, adds
// https to "example.com", refuses javascript: with a message, and Escape only closes it.
import { APP, check, createVerifiedUser, done, launch, uiLogin, watch } from '../lib.mjs'

const email = `links-${Date.now()}@example.com`
const password = 'Password123!'
const { call } = await createVerifiedUser({ email, password, name: 'Лина Ссылкина' })
const board = await call('POST', '/board/boards', { name: 'Ссылки' })
const todo = await call('POST', `/board/boards/${board._id}/columns`, { title: 'Сделать', position: 0 })
const card = await call('POST', `/board/columns/${todo._id}/task`, { title: 'Собрать ссылки', position: 0 })

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 860 } })
await context.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const page = await context.newPage(); watch(page, 'links')
let nativeDialogs = 0
page.on('dialog', async (d) => { nativeDialogs++; await d.dismiss() })
await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)
await page.goto(`${APP}/workspaces/${board._id}?task=${card._id}`)
const dialog = page.getByRole('dialog', { name: /Собрать ссылки/ })
await dialog.waitFor()

await dialog.locator('.cm-description-empty').click()
const editor = dialog.getByRole('textbox', { name: 'Описание' })
await editor.click()
await page.keyboard.type('Смотри документацию')
// Select the last word.
await editor.evaluate((node) => {
	const text = node.lastChild?.nodeType === 3 ? node.lastChild : node.querySelector('*')?.lastChild || node.firstChild
	const range = document.createRange()
	const start = text.textContent.indexOf('документацию')
	range.setStart(text, start)
	range.setEnd(text, start + 'документацию'.length)
	const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range)
})

await dialog.getByRole('toolbar', { name: 'Форматирование текста' }).getByRole('button').last().click()
const field = dialog.getByRole('textbox', { name: 'Адрес страницы или почты' })
await field.waitFor()
check('the link field opens in the editor', await field.isVisible())
check('the link field takes focus', await field.evaluate((node) => node === document.activeElement))

// A script address is refused with a message and the field stays open.
await field.fill('javascript:alert(1)')
await page.keyboard.press('Enter')
const error = dialog.getByRole('alert').filter({ hasText: 'Введите адрес сайта или электронную почту' })
await error.waitFor()
check('a script address is refused with a message', await error.isVisible())
check('the refused field is marked invalid', (await field.getAttribute('aria-invalid')) === 'true')

// A bare address gets https and wraps the selected word.
await field.fill('example.com/docs')
check('typing clears the message', !(await error.isVisible()))
await page.keyboard.press('Enter')
await field.waitFor({ state: 'detached' })
const wrapped = editor.locator('a', { hasText: 'документацию' })
check('the selected word becomes the link', (await wrapped.count()) === 1)
check('https is added to a bare address', (await wrapped.getAttribute('href')) === 'https://example.com/docs')
check('the editor gets focus back', await editor.evaluate((node) => node.contains(document.activeElement) || node === document.activeElement))

// With nothing selected, an email address is inserted as a mail link.
await editor.evaluate((node) => {
	const range = document.createRange(); range.selectNodeContents(node); range.collapse(false)
	const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range)
})
await dialog.getByRole('toolbar', { name: 'Форматирование текста' }).getByRole('button').last().click()
await field.waitFor()
await field.fill('team@example.com')
await dialog.getByRole('button', { name: 'Добавить', exact: true }).click()
const mail = editor.locator('a[href="mailto:team@example.com"]')
await mail.waitFor()
check('an email is inserted as a mail link', (await mail.textContent()) === 'team@example.com')

// Escape closes only the field, not the card.
await dialog.getByRole('toolbar', { name: 'Форматирование текста' }).getByRole('button').last().click()
await field.waitFor()
await page.keyboard.press('Escape')
await field.waitFor({ state: 'detached' })
check('Escape closes the link field', true)
check('Escape leaves the card open', await dialog.isVisible())

// Saved and shown as links.
await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
const shown = dialog.locator('.cm-description')
await shown.locator('a[href="https://example.com/docs"]').waitFor()
check('the saved description keeps both links', (await shown.locator('a').count()) === 2)
check('no browser prompt or alert appeared', nativeDialogs === 0)

await browser.close()
done()
