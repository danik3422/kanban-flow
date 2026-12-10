// "What's new": a new account is not shown old news; someone who used the app before an
// update sees it once, can open it again from the account menu, and its buttons lead to
// the feature.
import { APP, check, createVerifiedUser, done, launch, SHOTS, uiLogin, watch } from '../lib.mjs'

const email = `news-${Date.now()}@example.com`
const password = 'Password123!'
const { id } = await createVerifiedUser({ email, password, name: 'Нина Новостная' })

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await context.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const page = await context.newPage(); watch(page, 'news')
const news = page.getByRole('dialog', { name: 'Что нового в KanbanHub' })
// The dialog waits a moment after the page opens before it shows.
const settle = () => page.waitForTimeout(2500)

await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)
await settle()
check('a new account is not shown old news', !(await news.isVisible()))
await page.reload()
await settle()
check('nor after a reload', !(await news.isVisible()))

// As if this person last saw the news long before the latest release.
await page.evaluate((userId) => localStorage.setItem(`kh:whats-new-seen:${userId}`, '2000-01-01'), id)
await page.reload()
await news.waitFor()
check('after an update the news opens by itself', true)
check('it lists the new features', await news.getByRole('heading', { name: 'Связанные карточки' }).isVisible())
await page.screenshot({ path: `${SHOTS}s42-whats-new.png` })
await news.getByRole('button', { name: 'Понятно' }).click()
await news.waitFor({ state: 'hidden' })

await page.reload()
await settle()
check('it opens only once', !(await news.isVisible()))

await page.getByRole('button', { name: /^Меню аккаунта/ }).click()
await page.getByRole('menuitem', { name: 'Что нового' }).click()
await news.waitFor()
check('the account menu opens it any time', true)
await news.getByRole('listitem').filter({ hasText: 'Поиск находит карточки' }).getByRole('button', { name: 'Показать' }).click()
await news.waitFor({ state: 'hidden' })
await page.locator('.quick-switcher').waitFor()
check('"Show me" opens the feature', true)
await page.keyboard.press('Escape')

// The phone sheet, in the dark theme.
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'dark', storageState: await context.storageState() })
await phone.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const phonePage = await phone.newPage(); watch(phonePage, 'news-phone')
await phonePage.goto(`${APP}/workspaces`)
await phonePage.evaluate((userId) => localStorage.setItem(`kh:whats-new-seen:${userId}`, '2000-01-01'), id)
await phonePage.reload()
await phonePage.getByRole('dialog', { name: 'Что нового в KanbanHub' }).waitFor()
await phonePage.screenshot({ path: `${SHOTS}s42-whats-new-phone.png` })
check('on a phone it opens as a sheet', true)

await browser.close()
done()
