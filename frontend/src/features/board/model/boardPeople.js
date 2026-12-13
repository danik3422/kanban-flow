// The open board's people as the board shows them, from its member records.

const same = (left, right) => String(left) === String(right)

/**
 * Everyone on the board with their role (the creator is the owner), whether it is me, and
 * whether they are online now. Records whose user is gone are left out.
 */
export const boardPeopleOf = (members, { ownerId, meId, presence = {} } = {}) => members
	.filter((member) => member.user)
	.map((member) => ({
		id: member.user._id,
		_id: member.user._id,
		name: member.user.name || member.user.email,
		email: member.user.email,
		avatar: member.user.avatar,
		jobTitle: member.user.jobTitle,
		timezone: member.user.timezone,
		role: same(member.user._id, ownerId) ? 'owner' : member.role || 'member',
		isMe: same(member.user._id, meId),
		status: presence?.[member.user._id] === 'online' ? 'online' : undefined,
	}))

/** The people who manage the board: its admins and its creator. */
export const boardAdminsOf = (members, ownerId) => members
	.filter((member) => member.user && (member.role === 'admin' || same(member.user._id, ownerId)))
	.map((member) => member.user)

/** Whether this person watches the list. */
export const isWatching = (column, userId) => (column?.watchers || []).some((watcherId) => same(watcherId, userId))
