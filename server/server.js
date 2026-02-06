// server.js - メインサーバー

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const initializeSocket = require('./socket');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

// 静的ファイルの提供
app.use(express.static(path.join(__dirname, '../public')));

// ルートパス
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

app.get('/home', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/home.html'));
});

app.get('/room', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/room.html'));
});

app.get('/game', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/game.html'));
});

// Socket.IOの初期化
initializeSocket(io);

// サーバー起動
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`サーバー起動: http://localhost:${PORT}`);
});