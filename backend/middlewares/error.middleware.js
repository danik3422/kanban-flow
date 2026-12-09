// The API always answers in JSON, `{ message }`, even when something goes wrong before or
// outside a handler: a body that is not JSON, one that is too large, an unknown address,
// or an error a handler did not catch (Express 5 passes rejected promises here).

/** An /api address no route answers. */
export const apiNotFound = (_req, res) => res.status(404).json({ message: 'Not found' })

// Four arguments: Express recognises an error handler by them.
// eslint-disable-next-line no-unused-vars
export const errorHandler = (error, _req, res, next) => {
	if (res.headersSent) return next(error)
	if (error.type === 'entity.parse.failed') return res.status(400).json({ message: 'The request body is not valid JSON' })
	if (error.type === 'entity.too.large') return res.status(413).json({ message: 'The request is too large' })
	const status = Number(error.statusCode || error.status)
	// Our own errors and request errors (4xx) say what was wrong; nothing else leaves the server.
	if (status >= 400 && status < 500) return res.status(status).json({ message: error.expose === false ? 'Bad request' : error.message })
	console.error('Unhandled request error:', error)
	return res.status(500).json({ message: 'Internal server error' })
}
