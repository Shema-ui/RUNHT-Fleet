const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const config = require('./config');
const { requireAuth } = require('./auth');
const { generateObligations } = require('./obligations');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // correct client IPs behind the hosting proxy (rate limiting)
app.use(helmet());
if (config.corsOrigin) app.use(cors({ origin: config.corsOrigin }));
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/dashboard', requireAuth, require('./routes/dashboard'));
app.use('/api/motorcycles', requireAuth, require('./routes/motorcycles'));
app.use('/api/riders', requireAuth, require('./routes/riders'));
app.use('/api/payments', requireAuth, require('./routes/payments'));
app.use('/api/expenses', requireAuth, require('./routes/expenses'));
app.use('/api/maintenance', requireAuth, require('./routes/maintenance'));
app.use('/api/reports', requireAuth, require('./routes/reports'));
app.use('/api', (req, res) => res.status(404).json({ message: 'Not found.' }));

// In production the built web app is served by this same server.
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({
      message: 'This record already exists. Check unique fields such as the registration number, national ID or reference.',
    });
  }
  if (err.code === 'ER_NO_REFERENCED_ROW_2') {
    return res.status(400).json({ message: 'The selected motorcycle, rider or user could not be found.' });
  }
  if (err.expose && err.status) return res.status(err.status).json({ message: err.message });
  console.error(err);
  res.status(500).json({ message: 'Something went wrong. Please try again.' });
});

app.listen(config.port, () => console.log(`Fleet server listening on port ${config.port}`));

// Creates the weekly charges that are due. Runs at start-up and then on an interval.
function startScheduler() {
  const run = () =>
    generateObligations()
      .then((n) => {
        if (n) console.log(`Created ${n} weekly obligation(s)`);
      })
      .catch((err) => console.error('Obligation run failed:', err.message));
  run();
  setInterval(run, config.obligationIntervalMin * 60 * 1000).unref();
}
startScheduler();
