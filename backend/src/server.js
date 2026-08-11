require('dotenv').config();

const { app } = require('./app');
const { initializeDatabase } = require('./config/database');

const port = Number(process.env.PORT || 5000);

async function startServer() {
  try {
    await initializeDatabase();
  } catch (error) {
    if (process.env.AUTH_LOCAL_FALLBACK === 'true') {
      console.warn('Database unavailable; continuing in local fallback mode');
    } else {
      throw error;
    }
  }

  app.listen(port, () => {
    console.log(`ESL backend listening on port ${port}`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start backend', error);
  process.exit(1);
});