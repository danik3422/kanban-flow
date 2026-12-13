import { useEffect, useState } from 'react'
import { axiosInstance } from '../../../lib/axios'
import { isDevAuthBypass } from '../../../lib/devMode'

/** What this server can do for cards (uploads), asked once. Off until it answers. */
const useBoardFeatures = () => {
	const [features, setFeatures] = useState({ uploads: false })
	useEffect(() => {
		if (isDevAuthBypass) return
		axiosInstance.get('/board/features').then(({ data }) => setFeatures(data)).catch(() => {})
	}, [])
	return features
}

export default useBoardFeatures
