// storage.js - ゲームデータの保存と管理

class GameStorage {
  constructor() {
    this.rooms = new Map(); // roomId -> roomData
    this.players = new Map(); // socketId -> playerData
    this.games = new Map(); // roomId -> gameState
  }

  // ルーム管理
  createRoom(roomId, hostId, hostName) {
    const room = {
      id: roomId,
      hostId: hostId,
      hostName: hostName,
      players: [],
      config: {
        maxPlayers: 15,
        roles: {},
        discussionTime: 180, // 昼の議論時間（秒）
        nightTime: 60, // 夜の行動時間（秒）
        votingTime: 60 // 投票時間（秒）
      },
      status: 'waiting', // waiting, playing, finished
      createdAt: Date.now()
    };
    this.rooms.set(roomId, room);
    return room;
  }

  getRoom(roomId) {
    return this.rooms.get(roomId);
  }

  getRoomByPlayer(socketId) {
    const player = this.players.get(socketId);
    if (!player) return null;
    return this.rooms.get(player.roomId);
  }

  deleteRoom(roomId) {
    this.rooms.delete(roomId);
    this.games.delete(roomId);
  }

  updateRoomConfig(roomId, config) {
    const room = this.rooms.get(roomId);
    if (room) {
      room.config = { ...room.config, ...config };
    }
    return room;
  }

  // プレイヤー管理
  addPlayer(socketId, roomId, playerName) {
    const player = {
      id: socketId,
      name: playerName,
      roomId: roomId,
      isAlive: true,
      role: null,
      realRole: null, // バカ用の本当の役職
      team: null,
      joinedAt: Date.now()
    };

    this.players.set(socketId, player);

    const room = this.rooms.get(roomId);
    if (room) {
      room.players.push(player);
    }

    return player;
  }

  getPlayer(socketId) {
    return this.players.get(socketId);
  }

  removePlayer(socketId) {
    const player = this.players.get(socketId);
    if (!player) return null;

    const room = this.rooms.get(player.roomId);
    if (room) {
      // プレイヤーを「切断中」状態にするが、すぐには削除しない
      const playerInRoom = room.players.find(p => p.id === socketId);
      if (playerInRoom) {
        playerInRoom.disconnected = true;
        playerInRoom.disconnectTime = Date.now();
      }

      // 30秒後も再接続がなければ完全に削除
      setTimeout(() => {
        const stillDisconnected = room.players.find(p => p.id === socketId && p.disconnected);
        if (stillDisconnected) {
          room.players = room.players.filter(p => p.id !== socketId);

          // ホストが退出した場合、次のプレイヤーをホストにする
          if (room.hostId === socketId && room.players.length > 0) {
            room.hostId = room.players[0].id;
            room.hostName = room.players[0].name;
          }

          // プレイヤーがいなくなったらルームを削除
          if (room.players.length === 0) {
            this.deleteRoom(player.roomId);
          }
        }
      }, 30000); // 30秒の猶予
    }

    this.players.delete(socketId);
    return player;
  }

  // プレイヤーの再接続
  reconnectPlayer(oldSocketId, newSocketId, roomId) {
    const room = this.rooms.get(roomId);
    if (!room) return null;

    const player = room.players.find(p => p.id === oldSocketId);
    if (player) {
      player.id = newSocketId;
      player.disconnected = false;
      delete player.disconnectTime;

      // players Mapも更新
      this.players.delete(oldSocketId);
      this.players.set(newSocketId, player);

      return player;
    }
    return null;
  }

  getPlayersInRoom(roomId) {
    const room = this.rooms.get(roomId);
    return room ? room.players : [];
  }

  // ゲーム状態管理
  createGame(roomId, roles) {
    const game = {
      roomId: roomId,
      phase: 'voting', // day, night
      dayCount: 1,
      nightActions: new Map(), // playerId -> action
      votes: new Map(), // playerId -> targetId
      history: [],
      provokerVotes: new Map(), // 挑発者による追加票
      cleanedPlayers: new Set(), // クリーナーで役職が隠されたプレイヤー
      bomberBombs: new Map(), // ボマーの爆弾 playerId -> Set of targetIds
      ghostCandles: new Map(), // ゴーストのろうそく ghostId -> targetId
      thiefInheritedRole: new Map(), // シーフが盗んだ役職
      survivorLives: new Map(), // サバイバーの残り命
      usedAbilities: new Map(), // 使用済み能力回数 playerId -> count
      doctorLastTarget: new Map(), // ドクターの前回対象
      policeLastTarget: new Map(), // ポリスの前回対象
      startedAt: Date.now()
    };

    this.games.set(roomId, game);
    return game;
  }

  getGame(roomId) {
    return this.games.get(roomId);
  }

  updateGamePhase(roomId, phase) {
    const game = this.games.get(roomId);
    if (game) {
      game.phase = phase;
      if (phase === 'day') {
        game.dayCount++;
        game.nightActions.clear();
      } else if (phase === 'night') {
        game.votes.clear();
      }
    }
    return game;
  }

  addNightAction(roomId, playerId, action) {
    const game = this.games.get(roomId);
    if (game) {
      game.nightActions.set(playerId, action);
    }
  }

  addVote(roomId, playerId, targetId) {
    const game = this.games.get(roomId);
    if (game) {
      game.votes.set(playerId, targetId);
    }
  }

  addHistory(roomId, event) {
    const game = this.games.get(roomId);
    if (game) {
      game.history.push({
        ...event,
        timestamp: Date.now(),
        day: game.dayCount,
        phase: game.phase
      });
    }
  }

  // 能力使用回数の管理
  incrementAbilityUsage(roomId, playerId) {
    const game = this.games.get(roomId);
    if (game) {
      const current = game.usedAbilities.get(playerId) || 0;
      game.usedAbilities.set(playerId, current + 1);
    }
  }

  getAbilityUsage(roomId, playerId) {
    const game = this.games.get(roomId);
    return game ? (game.usedAbilities.get(playerId) || 0) : 0;
  }

  // 統計情報
  getRoomList() {
    return Array.from(this.rooms.values()).map(room => ({
      id: room.id,
      hostName: room.hostName,
      playerCount: room.players.length,
      maxPlayers: room.config.maxPlayers,
      status: room.status
    }));
  }
}

module.exports = new GameStorage();