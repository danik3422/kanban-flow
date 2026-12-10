import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LOCALES, loadLanguage, SUPPORTED_LANGUAGES } from '../../i18n/translate.js'
import { MAX_RELEASES_SHOWN, RELEASES, markReleasesSeen, readLastSeen, releaseDate, releasesToShow } from './releases.js'

await Promise.all(SUPPORTED_LANGUAGES.map(loadLanguage))

const memoryStorage = () => {
	const values = new Map()
	return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)) }
}

const release = (id) => ({ id, items: [] })
const LIST = [release('2027-03-01'), release('2027-02-01b'), release('2027-02-01'), release('2027-01-15')]

describe('releasesToShow', () => {
	it('shows the releases newer than the last one seen', () => {
		assert.deepEqual(releasesToShow(LIST, { lastSeen: '2027-02-01' }).map((item) => item.id), ['2027-03-01', '2027-02-01b'])
	})

	it('shows nothing once the newest has been seen', () => {
		assert.deepEqual(releasesToShow(LIST, { lastSeen: '2027-03-01', joinedAt: '2020-01-01' }), [])
	})

	it('with nothing seen here, shows what came out after the account was made', () => {
		assert.deepEqual(releasesToShow(LIST, { joinedAt: '2027-02-01T09:30:00.000Z' }).map((item) => item.id), ['2027-03-01', '2027-02-01b'])
	})

	it('a new account starts without old news', () => {
		assert.deepEqual(releasesToShow(LIST, { joinedAt: '2027-03-01T08:00:00.000Z' }), [])
		assert.deepEqual(releasesToShow(LIST, {}), [])
	})

	it('shows at most a few releases at once', () => {
		assert.equal(releasesToShow(LIST, { lastSeen: '2000-01-01' }).length, MAX_RELEASES_SHOWN)
	})
})

describe('seen releases', () => {
	it('are remembered per person, as the newest release', () => {
		const storage = memoryStorage()
		assert.equal(readLastSeen('a', storage), null)
		markReleasesSeen('a', LIST, storage)
		assert.equal(readLastSeen('a', storage), '2027-03-01')
		assert.equal(readLastSeen('b', storage), null)
	})

	it('survive a storage that throws', () => {
		const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
		assert.equal(readLastSeen('a', broken), null)
		assert.doesNotThrow(() => markReleasesSeen('a', LIST, broken))
	})
})

describe('RELEASES', () => {
	it('are listed newest first with ids that sort by date', () => {
		for (const { id } of RELEASES) assert.match(id, /^\d{4}-\d{2}-\d{2}[a-z]?$/)
		const ids = RELEASES.map((item) => item.id)
		assert.deepEqual(ids, [...ids].sort().reverse())
		assert.equal(new Set(ids).size, ids.length)
	})

	it('have a title and text in every language', () => {
		for (const language of SUPPORTED_LANGUAGES) {
			for (const { items } of RELEASES) {
				for (const { key } of items) {
					const texts = LOCALES[language].whatsNew.items[key]
					assert.ok(texts?.title && texts?.text, `${language}: whatsNew.items.${key}`)
				}
			}
		}
	})

	it('dates show on their own day in any time zone', () => {
		assert.equal(new Date(releaseDate('2027-02-01b')).getDate(), 1)
	})
})
