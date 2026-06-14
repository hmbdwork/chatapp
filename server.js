require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const path = require('path');
const Message = require('./models/Message');
const User = require('./models/User');
const groups = require('./data/groups.json');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/chatapp';

mongoose.connect(MONGODB_URI)
  .then(() => console.log('MongoDB connected'))
  .catch(err => console.error('MongoDB connection error:', err));

app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/groups', (req, res) => {
  res.json(groups);
});

app.get('/api/messages/:group', async (req, res) => {
  try {
    const messages = await Message.find({ group: req.params.group })
      .sort({ timestamp: -1 })
      .limit(50)
      .lean();
    res.json(messages.reverse());
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

const onlineUsers = new Map();

io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  socket.on('register', async (userData) => {
    const user = {
      name: userData.name || 'Anonymous',
      gender: userData.gender || 'other',
      country: userData.country || '',
      socketId: socket.id,
      currentGroup: 'world'
    };
    onlineUsers.set(socket.id, user);

    try {
      await User.findOneAndUpdate(
        { socketId: socket.id },
        user,
        { upsert: true, new: true }
      );
    } catch (err) {
      console.error('Error saving user:', err);
    }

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
      const messages = await Message.find({ group: groupId })
        .sort({ timestamp: -1 })
        .limit(50)
        .lean();
      socket.emit('message-history', messages.reverse());
    } catch (err) {
      socket.emit('message-history', []);
    }
  });

  socket.on('send-message', async (data) => {
    const user = onlineUsers.get(socket.id);
    if (!user) return;

    const text = (data.text || '').trim();
    if (!text || text.length > 1000) return;

    const message = {
      text,
      senderName: user.name,
      senderGender: user.gender,
      group: user.currentGroup,
      timestamp: new Date()
    };

    try {
      const saved = await new Message(message).save();
      io.to(user.currentGroup).emit('new-message', {
        _id: saved._id,
        text: saved.text,
        senderName: saved.senderName,
        senderGender: saved.senderGender,
        group: saved.group,
        timestamp: saved.timestamp
      });
    } catch (err) {
      console.error('Error saving message:', err);
    }
  });

  socket.on('disconnect', async () => {
    const user = onlineUsers.get(socket.id);
    if (user && user.currentGroup) {
      io.to(user.currentGroup).emit('user-count', getRoomCount(user.currentGroup) - 1);
    }
    onlineUsers.delete(socket.id);

    try {
      await User.deleteOne({ socketId: socket.id });
    } catch (err) {
      console.error('Error removing user:', err);
    }
  });
});

function getRoomCount(room) {
  const r = io.sockets.adapter.rooms.get(room);
  return r ? r.size : 0;
}

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
