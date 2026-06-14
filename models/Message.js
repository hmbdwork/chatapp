const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  text: { type: String, required: true, maxlength: 1000 },
  senderName: { type: String, default: 'Anonymous' },
  senderGender: { type: String, enum: ['male', 'female', 'other'], default: 'other' },
  group: { type: String, required: true, index: true },
  timestamp: { type: Date, default: Date.now }
});

messageSchema.index({ group: 1, timestamp: -1 });

module.exports = mongoose.model('Message', messageSchema);
