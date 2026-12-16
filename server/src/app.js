const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const env = require('./config/env');
const routes = require('./routes');
const { UPLOAD_DIR } = require('./middleware/upload');
const { notFound, errorHandler } = require('./middleware/errorHandler');

// The built web app (npm run build). With SERVE_CLIENT=true one server hosts the app, the API and the socket on one URL.
const CLIENT_DIST = path.join(__dirname, '..', '..', 'client', 'dist');

const createApp = () => {
	const app = express();
	app.use(
		helmet({
			crossOriginResourcePolicy: { policy: 'cross-origin' },
			// Pasted-image and voice-note previews are blob: URLs made in the browser
			contentSecurityPolicy: { directives: { imgSrc: ["'self'", 'data:', 'blob:'], mediaSrc: ["'self'", 'blob:'] } },
		})
	);
	app.use(cors({ origin: env.clientOrigins, credentials: true }));
	app.use(express.json({ limit: '100kb' }));
	// Uploaded files: never let a browser guess a type and run it
	app.use('/uploads', express.static(UPLOAD_DIR, { setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff') }));
	app.use('/api', routes);
	if (env.serveClient && fs.existsSync(CLIENT_DIST)) {
		app.use(express.static(CLIENT_DIST));
		// Any other page (/chats/123, /login, ...) is a route of the single-page app
		app.get(/^\/(?!api\/|uploads\/|socket\.io\/).*/, (_req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
	}
	app.use(notFound);
	app.use(errorHandler);
	return app;
};

module.exports = createApp;
