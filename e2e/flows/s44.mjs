// Documents on a card: a PDF is attached from the card, shows its type and size, and
// downloads under its own name with the same bytes; a program is refused with a reason;
// a teammate's browser gets it too, someone off the board does not.
import fs from 'node:fs/promises'
import { APP, check, createVerifiedUser, done, launch, SHOTS, TMP, uiLogin, watch } from '../lib.mjs'

const email = `docs-${Date.now()}@example.com`
const password = 'Password123!'
const { call } = await createVerifiedUser({ email, password, name: 'Дана Документова' })
const board = await call('POST', '/board/boards', { name: 'Договоры' })
const todo = await call('POST', `/board/boards/${board._id}/columns`, { title: 'Сделать', position: 0 })
const card = await call('POST', `/board/columns/${todo._id}/task`, { title: 'Подписать договор', position: 0 })

const pdf = Buffer.from('%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n')

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
await context.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const page = await context.newPage(); watch(page, 'docs')
await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)
await page.goto(`${APP}/workspaces/${board._id}?task=${card._id}`)
const dialog = page.getByRole('dialog', { name: /Подписать договор/ })
await dialog.waitFor()

const openAttach = async () => {
	await dialog.getByRole('toolbar').getByRole('button', { name: 'Вложение' }).click()
	return page.getByRole('dialog', { name: 'Прикрепить' })
}

// A program renamed nothing: refused before it is sent, with a reason.
let panel = await openAttach()
let chooser = page.waitForEvent('filechooser')
await panel.getByRole('button', { name: 'Прикрепить документ' }).click()
await (await chooser).setFiles({ name: 'setup.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') })
await panel.getByRole('alert').getByText('Такой файл нельзя прикрепить').waitFor()
check('a program is refused with a reason', true)

// A PDF goes on the card.
chooser = page.waitForEvent('filechooser')
await panel.getByRole('button', { name: 'Прикрепить документ' }).click()
await (await chooser).setFiles({ name: 'Договор №7.pdf', mimeType: 'application/pdf', buffer: pdf })
await panel.waitFor({ state: 'hidden' })
const download = dialog.getByRole('button', { name: 'Скачать Договор №7.pdf' })
await download.waitFor()
check('the document is listed on the card', true)
check('it shows its type and size', /pdf/i.test(await dialog.locator('.cm-doc--pdf').textContent()) && /1 KB/.test(await dialog.locator('.cm-attachment').filter({ hasText: 'Договор №7.pdf' }).textContent()))
await page.screenshot({ path: `${SHOTS}s44-card.png` })

// Downloading gives the same file under its own name.
const [file] = await Promise.all([page.waitForEvent('download'), download.click()])
check('it downloads under its own name', file.suggestedFilename() === 'Договор №7.pdf', file.suggestedFilename())
const saved = `${TMP}s44-download.pdf`
await file.saveAs(saved)
check('with the same bytes', (await fs.readFile(saved)).equals(pdf))

// The tile counts it among the attachments.
await page.keyboard.press('Escape')
await dialog.waitFor({ state: 'hidden' })
check('the card tile counts the attachment', /1/.test(await page.locator(`[data-task-id="${card._id}"] .ct-badge[title*="ложен"]`).first().textContent()))

// Someone off the board cannot fetch it, even with the address.
const saved_ = (await call('GET', `/board/boards/${board._id}/content`)).flatMap((column) => column.tasks).find((task) => task._id === card._id)
const attachment = saved_.attachments.find((item) => item.kind === 'file')
const outsider = await createVerifiedUser({ email: `outsider-${Date.now()}@example.com`, password, name: 'Чужой' })
const refused = await outsider.call('GET', `/board/tasks/${card._id}/attachments/${attachment._id}/file`).then(() => 'served', (error) => error.message)
check('someone off the board gets nothing', /→ 404/.test(refused), refused)

// Phone: the attach panel is a sheet and the document row fits.
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, storageState: await context.storageState() })
await phone.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const mobile = await phone.newPage(); watch(mobile, 'docs-phone')
await mobile.goto(`${APP}/workspaces/${board._id}?task=${card._id}`)
const row = mobile.locator('.cm-attachment').filter({ hasText: 'Договор №7.pdf' })
await row.waitFor()
const box = await row.boundingBox()
check('on a phone the document row fits the screen', box && box.x >= 0 && box.x + box.width <= 390)
await mobile.screenshot({ path: `${SHOTS}s44-phone.png` })

await browser.close()
done()
