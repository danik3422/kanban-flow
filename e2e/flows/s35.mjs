// "Download my data" in Settings → Account gives one JSON file with the profile and the
// boards; the delete-account dialog offers the same download before anything is deleted.
import fs from 'node:fs'
import { APP, check, createVerifiedUser, done, launch, uiLogin, watch } from '../lib.mjs'

const email = `keeper-${Date.now()}@example.com`
const password = 'Password123!'
const { call } = await createVerifiedUser({ email, password, name: 'Ксения Хранитель' })
const board = await call('POST', '/board/boards', { name: 'Рецепты' })
const list = await call('POST', `/board/boards/${board._id}/columns`, { title: 'Попробовать', position: 0 })
await call('POST', `/board/columns/${list._id}/task`, { title: 'Борщ' })

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
await context.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const page = await context.newPage(); watch(page, 'keeper')
await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)

await page.goto(`${APP}/settings#account`)
const button = page.locator('[data-action=export-account]')
await button.waitFor()
check('settings offer to download my data', (await button.innerText()).trim() === 'Скачать')
const [download] = await Promise.all([page.waitForEvent('download'), button.click()])
check('the file is named for the data and the day', /^kanbanhub-data-\d{4}-\d{2}-\d{2}\.json$/.test(download.suggestedFilename()), download.suggestedFilename())
const file = JSON.parse(fs.readFileSync(await download.path(), 'utf8'))
check('the file holds my profile', file.format === 'kanbanhub-account' && file.profile.email === email)
check('the file holds my board with its cards', file.boards[0]?.name === 'Рецепты' && file.boards[0].columns[0].cards[0].title === 'Борщ')
await page.getByText('Ваши данные скачаны.').waitFor()
check('a message confirms the download', true)

await page.goto(`${APP}/settings#security`)
await page.locator('[data-action=delete-account]').click()
const dialog = page.getByRole('dialog', { name: 'Удалить ваш аккаунт?' })
await dialog.waitFor()
const again = dialog.locator('[data-action=export-before-delete]')
check('the delete dialog offers a copy first', await again.isVisible())
const [second] = await Promise.all([page.waitForEvent('download'), again.click()])
check('the copy downloads from the dialog', second.suggestedFilename().endsWith('.json'))
check('the dialog stays open after the download', await dialog.isVisible())

await browser.close()
done()
