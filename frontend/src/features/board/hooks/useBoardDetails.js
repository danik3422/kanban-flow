import { useEffect, useState } from 'react'
import { axiosInstance } from '../../../lib/axios'
import { devBoardInvites, devBoardMembers, isDevAuthBypass } from '../../../lib/devMode'

const ACTIVITY_LIMIT = 200

/**
 * What the open board's side panels need besides its cards: its members and invites
 * (kept by the sharing hook, filled here) and its recent activity. Plain members cannot
 * list invites, so that request is skipped for them. A new board starts empty and
 * loading; answers for a board left meanwhile are dropped.
 *
 * Returns { activities, isActivityLoading, addActivity }.
 */
const useBoardDetails = ({ boardId, role, setMembers, setInvites }) => {
	const [activities, setActivities] = useState([])
	const [isActivityLoading, setIsActivityLoading] = useState(Boolean(boardId))
	const [forBoard, setForBoard] = useState(boardId)
	if (forBoard !== boardId) {
		setForBoard(boardId)
		setActivities([])
		setIsActivityLoading(Boolean(boardId) && !isDevAuthBypass)
	}

	useEffect(() => {
		if (!boardId) return undefined
		if (isDevAuthBypass) {
			setMembers(devBoardMembers)
			setInvites(devBoardInvites)
			return undefined
		}
		const canSeeInvites = role !== 'member'
		let isCurrent = true
		Promise.allSettled([
			axiosInstance.get(`/board/boards/${boardId}/members`),
			canSeeInvites ? axiosInstance.get(`/board/boards/${boardId}/invites`) : Promise.resolve({ data: [] }),
			axiosInstance.get(`/board/boards/${boardId}/activity`),
		])
			.then(([membersResult, invitesResult, activitiesResult]) => {
				if (!isCurrent) return
				if (membersResult.status === 'fulfilled') setMembers(membersResult.value.data)
				if (invitesResult.status === 'fulfilled') setInvites(invitesResult.value.data)
				if (activitiesResult.status === 'fulfilled') setActivities(activitiesResult.value.data)
			})
			.finally(() => {
				if (isCurrent) setIsActivityLoading(false)
			})
		return () => {
			isCurrent = false
		}
	}, [boardId, role, setMembers, setInvites])

	// Newest first; a repeated event replaces its earlier copy.
	const addActivity = (activity) => setActivities((current) => [
		activity,
		...current.filter((item) => item._id !== activity._id),
	].slice(0, ACTIVITY_LIMIT))

	return { activities, isActivityLoading, addActivity }
}

export default useBoardDetails
