require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const libraryRoutes = require('./library');
const subscriptions = require('./subscriptions');
const { expireMemberships } = require('./membership');

const app = express();
app.use(cors());
app.post(
  '/api/subscriptions/webhook',
  express.raw({ type: 'application/json' }),
  subscriptions.webhookHandler
);
app.use(express.json({ limit: '1mb' }));
app.use('/uploads/covers', express.static(path.join(__dirname, 'uploads', 'covers')));
app.use('/uploads/writing', express.static(path.join(__dirname, 'uploads', 'writing')));

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', require('./auth'));
app.use('/api/ebooks', require('./ebooks'));
app.use('/api/library', libraryRoutes);
app.use('/api/writing', require('./writing'));
app.use('/api/subscriptions', subscriptions.router);
app.use('/api/community', require('./community'));
app.use('/api/authors', require('./authors'));
app.use('/api/challenges', require('./challenges'));

const clientDist = path.join(__dirname, '..', 'client', 'dist');
app.use(express.static(clientDist));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(clientDist, 'index.html'), err => {
    if (err) next(err);
  });
});

const port = process.env.PORT || 5000;
app.listen(port, () => console.log(`Server on http://localhost:${port}`));

expireMemberships().catch(err => console.error('Could not expire completed memberships', err));
setInterval(() => {
  expireMemberships().catch(err => console.error('Could not expire completed memberships', err));
}, 60 * 60 * 1000).unref();
