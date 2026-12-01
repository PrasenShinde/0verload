const mongoose = require('mongoose');
const env = require('./env');

mongoose.set('strictQuery', true);

async function connectDB() {
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 15000 });
  console.log(`[db] Connected to MongoDB (${mongoose.connection.name})`);

  mongoose.connection.on('error', (err) => console.error('[db] Connection error:', err.message));
  mongoose.connection.on('disconnected', () => console.warn('[db] Disconnected'));
}

module.exports = connectDB;
