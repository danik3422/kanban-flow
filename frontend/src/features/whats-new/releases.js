import { AlarmClock, CheckSquare, Download, FileText, Filter, Gauge, GitFork, LayoutTemplate, Link2, ListChecks, Mail, PlayCircle, Search, Sunrise, Timer, Upload } from 'lucide-react'

// What changed, release by release, newest first, in words for the people who use the
// app (CHANGELOG.md is the full list, including self-hosting notes). Each release is
// shown once after an update in "What's new"; add one here, with its texts under
// whatsNew.items in every locale, whenever a release brings something people will notice.
//
// `id` is the release date (YYYY-MM-DD, with a letter after it for a second release on
// the same day); the ids are compared as text, so they must sort by date. Each item has
// an icon, a colour (`tone`, as in the tips) and optionally an `action`: an app event to
// fire or a page to open (`state` is passed to the route), like the tips.
export const RELEASES = [
	{
		id: '2026-12-13',
		items: [
			{ key: 'today', icon: Sunrise, tone: 'amber', action: { to: '/today' } },
			{ key: 'dependencyMap', icon: GitFork, tone: 'violet' },
			{ key: 'weeklySummary', icon: Mail, tone: 'blue', action: { to: '/settings#notifications' } },
			{ key: 'startReminders', icon: PlayCircle, tone: 'teal' },
			{ key: 'bulkActions', icon: CheckSquare, tone: 'teal' },
			{ key: 'documents', icon: FileText, tone: 'blue' },
			{ key: 'itemReminders', icon: AlarmClock, tone: 'amber' },
		],
	},
	{
		id: '2026-12-10',
		items: [
			{ key: 'cardLinks', icon: Link2, tone: 'violet' },
			{ key: 'checklistPeople', icon: ListChecks, tone: 'teal' },
			{ key: 'mineAndFilters', icon: Filter, tone: 'amber' },
			{ key: 'cardSearch', icon: Search, tone: 'blue', action: { event: 'kh:search' } },
			{ key: 'listLimits', icon: Gauge, tone: 'rose' },
			{ key: 'timeReport', icon: Timer, tone: 'slate' },
			{ key: 'cardTemplates', icon: LayoutTemplate, tone: 'teal' },
			{ key: 'csvImport', icon: Upload, tone: 'blue', action: { to: '/workspaces', state: { importBoard: true } } },
			{ key: 'dataDownload', icon: Download, tone: 'violet', action: { to: '/settings#account' } },
		],
	},
]

// At most this many releases at once after an update; older ones are in the full changelog.
export const MAX_RELEASES_SHOWN = 3

const seenKey = (userId) => `kh:whats-new-seen:${userId}`

/** The newest release this person has been shown on this device, or null. */
export const readLastSeen = (userId, storage = globalThis.localStorage) => {
	try {
		return storage?.getItem(seenKey(userId)) || null
	} catch {
		return null
	}
}

export const markReleasesSeen = (userId, releases = RELEASES, storage = globalThis.localStorage) => {
	if (!releases.length) return
	try {
		storage?.setItem(seenKey(userId), releases[0].id)
	} catch {
		// Only a preference: the worst case is seeing the news again.
	}
}

/**
 * The releases to show: everyone who opens the app after an update sees what is new,
 * once. With a release seen on this device, the ones newer than it; with nothing seen
 * here yet (a new account or device), the latest release only.
 */
export const releasesToShow = (releases, { lastSeen } = {}) => {
	if (!lastSeen) return releases.slice(0, 1)
	return releases.filter((release) => release.id > lastSeen).slice(0, MAX_RELEASES_SHOWN)
}

/** A release id as a date to show: noon, so no time zone moves it to the day before. */
export const releaseDate = (id) => `${id.slice(0, 10)}T12:00:00`
