/**
 * A small in-memory limiter for socket events: at most `limit` calls per `windowMs` for each key (a user id).
 * Per user, not per socket, so opening more tabs does not give more allowance. One server process only (see assignment D2).
 */
const createRateLimiter = ({ limit, windowMs }) => {
	const windows = new Map(); // key -> { count, resetAt }

	// Forget users whose window is over, so the map does not grow forever
	const sweep = setInterval(() => {
		const now = Date.now();
		for (const [key, w] of windows) if (w.resetAt <= now) windows.delete(key);
	}, windowMs);
	sweep.unref();

	/** true if the call is allowed (and counts it), false if the key is over the limit */
	return (key) => {
		const now = Date.now();
		const w = windows.get(key);
		if (!w || w.resetAt <= now) {
			windows.set(key, { count: 1, resetAt: now + windowMs });
			return true;
		}
		if (w.count >= limit) return false;
		w.count += 1;
		return true;
	};
};

module.exports = { createRateLimiter };
