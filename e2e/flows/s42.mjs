// "What's new": everyone who opens the app after an update sees it once, new accounts
// too; the account menu opens it again, and its buttons lead to the feature.
import { APP, check, createVerifiedUser, done, launch, SHOTS, uiLogin, watch } from '../lib.mjs'

const email = `news-${Date.now()}@example.com`
const password = 'Password123!'
const { id } = await createVerifiedUser({ email, password, name: 'Нина Новостная' })

const browser = await launch({ whatsNew: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await context.addInitScript(() => localStorage.setItem('kanban-language', 'ru'))
const page = await context.newPage(); watch(page, 'news')
const news = page.getByRole('dialog', { name: 'Что нового в KanbanHub' })
// The dialog waits a moment after the page opens before it shows.
const settle = () => page.waitForTimeout(2500)

await page.goto(`${APP}/login`)
await uiLogin(page, email, password)
await page.waitForURL(/\/workspaces/)
await news.waitFor()
check('everyone who comes after an update sees the news, a new account too', true)
check('it lists the newest features', await news.getByRole('heading', { name: 'Сегодня: ваш день на одной странице' }).isVisible() && await news.getByRole('heading', { name: 'Изменения сразу во многих карточках' }).isVisible())
check('older releases wait for the account menu', !(await news.getByRole('heading', { name: 'Связанные карточки' }).isVisible()))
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
