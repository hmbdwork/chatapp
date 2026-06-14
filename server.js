require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const groups = require('./data/groups.json');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI;

let db = null;
let Message = null;

const memoryStore = new Map();
const MAX_MESSAGES = 100;

function getMemoryMessages(group) {
  if (!memoryStore.has(group)) memoryStore.set(group, []);
  return memoryStore.get(group);
}

function addMemoryMessage(msg) {
  const messages = getMemoryMessages(msg.group);
  msg._id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  messages.push(msg);
  if (messages.length > MAX_MESSAGES) messages.shift();
  return msg;
}

async function connectDB() {
  if (!MONGODB_URI) {
    console.log('No MONGODB_URI set - using in-memory storage');
    return;
  }
  try {
    const mongoose = require('mongoose');
    await mongoose.connect(MONGODB_URI);
    Message = require('./models/Message');
    db = mongoose;
    console.log('MongoDB connected');
  } catch (err) {
    console.log('MongoDB connection failed - using in-memory storage:', err.message);
  }
}

async function getMessages(group, limit = 50) {
  if (db && Message) {
    const msgs = await Message.find({ group }).sort({ timestamp: -1 }).limit(limit).lean();
    return msgs.reverse();
  }
  return getMemoryMessages(group).slice(-limit);
}

async function saveMessage(msgData) {
  if (db && Message) {
    const saved = await new Message(msgData).save();
    return { _id: saved._id, text: saved.text, senderName: saved.senderName, senderGender: saved.senderGender, group: saved.group, timestamp: saved.timestamp };
  }
  msgData.timestamp = new Date();
  return addMemoryMessage(msgData);
}

connectDB();

app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/groups', (req, res) => {
  res.json(groups);
});

app.get('/api/messages/:group', async (req, res) => {
  try {
    const messages = await getMessages(req.params.group);
    res.json(messages);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

const onlineUsers = new Map();

io.on('connection', (socket) => {
  socket.on('register', (userData) => {
    const user = {
      name: userData.name || 'Anonymous',
      gender: userData.gender || 'other',
      country: userData.country || '',
      socketId: socket.id,
      currentGroup: 'world'
    };
    onlineUsers.set(socket.id, user);
    socket.join('world');
    io.to('world').emit('user-count', getRoomCount('world'));
  });

  socket.on('join-group', async (groupId) => {
    const user = onlineUsers.get(socket.id);
    if (!user) return;

    const previousGroup = user.currentGroup;
    if (previousGroup) {
      socket.leave(previousGroup);
      io.to(previousGroup).emit('user-count', getRoomCount(previousGroup) - 1);
    }

    user.currentGroup = groupId;
    socket.join(groupId);
    io.to(groupId).emit('user-count', getRoomCount(groupId));

    try {
      const messages = await getMessages(groupId);
      socket.emit('message-history', messages);
    } catch (err) {
      socket.emit('message-history', []);
    }
  });

  socket.on('send-message', async (data) => {
    const user = onlineUsers.get(socket.id);
    if (!user) return;

    const text = (data.text || '').trim();
    if (!text || text.length > 1000) return;

    const msgData = {
      text,
      senderName: user.name,
      senderGender: user.gender,
      group: user.currentGroup,
      timestamp: new Date()
    };

    try {
      const saved = await saveMessage(msgData);
      io.to(user.currentGroup).emit('new-message', saved);
    } catch (err) {
      console.error('Error saving message:', err);
    }
  });

  socket.on('disconnect', () => {
    const user = onlineUsers.get(socket.id);
    if (user && user.currentGroup) {
      io.to(user.currentGroup).emit('user-count', getRoomCount(user.currentGroup) - 1);
    }
    onlineUsers.delete(socket.id);
  });
});

function getRoomCount(room) {
  const r = io.sockets.adapter.rooms.get(room);
  return r ? r.size : 0;
}

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
