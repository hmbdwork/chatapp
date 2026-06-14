const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, default: 'Anonymous' },
  gender: { type: String, enum: ['male', 'female', 'other'], default: 'other' },
  country: { type: String, default: '' },
  socketId: { type: String, required: true, unique: true },
  currentGroup: { type: String, default: 'world' },
  lastSeen: { type: Date, default: Date.now }
});

module.exports = mongoose.model('User', userSchema);
