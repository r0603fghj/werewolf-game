// socket.js - Socket.IOイベント管理

const gameManager = require('./game/gameManager');

function initializeSocket(io) {
  // gameManagerにIOを設定
  gameManager.setIO(io);

  io.on('connection', (socket) => {
    console.log(`ユーザー接続: ${socket.id}`);

    // ルーム作成
    socket.on('create-room', (data, callback) => {
      try {
        const { playerName } = data;
        console.log(`ルーム作成: ${playerName} (${socket.id})`);

        const room = gameManager.createRoom(socket.id, playerName);

        // Socket.IOのルームに参加
        socket.join(room.id);

        console.log(`ルーム作成成功: ${room.id}, プレイヤー数: ${room.players.length}`);

        callback({ success: true, room });

        // ルーム内の全員に更新を通知
        io.to(room.id).emit('room-updated', {
          room,
          players: room.players
        });
      } catch (error) {
        console.error('ルーム作成エラー:', error);
        callback({ success: false, error: error.message });
      }
    });

    // ルーム参加
    socket.on('join-room', (data, callback) => {
      try {
        const { roomId, playerName } = data;
        console.log(`ルーム参加試行: ${playerName} -> ${roomId} (${socket.id})`);

        const result = gameManager.joinRoom(socket.id, roomId, playerName);

        if (!result.success) {
          console.log(`ルーム参加失敗: ${result.error}`);
          callback(result);
          return;
        }

        // Socket.IOのルームに参加
        socket.join(roomId);

        console.log(`ルーム参加成功: ${roomId}, プレイヤー数: ${result.room.players.length}`);

        callback({ success: true, room: result.room, player: result.player });

        // ルーム内の全員に更新を通知
        io.to(roomId).emit('room-updated', {
          room: result.room,
          players: result.room.players
        });

        // 新規参加を通知
        socket.to(roomId).emit('player-joined', {
          player: result.player
        });
      } catch (error) {
        console.error('ルーム参加エラー:', error);
        callback({ success: false, error: error.message });
      }
    });

    // ルーム設定更新
    socket.on('update-room-config', (data, callback) => {
      try {
        const { roomId, config } = data;
        console.log(`設定更新: ${roomId}`, config);

        const room = gameManager.updateRoomConfig(roomId, config);

        if (!room) {
          callback({ success: false, error: 'ルームが見つかりません' });
          return;
        }

        console.log(`設定更新成功: ${roomId}`);
        callback({ success: true, room });

        // ルーム内の全員に更新を通知
        io.to(roomId).emit('room-config-updated', {
          config: room.config
        });

        io.to(roomId).emit('room-updated', {
          room: room,
          players: room.players
        });
      } catch (error) {
        console.error('設定更新エラー:', error);
        callback({ success: false, error: error.message });
      }
    });

    // ゲーム開始
    socket.on('start-game', (data, callback) => {
      try {
        const { roomId } = data;
        console.log('ゲーム開始リクエスト:', roomId);

        const result = gameManager.startGame(roomId);

        if (!result.success) {
          console.log('ゲーム開始失敗:', result.error);
          callback(result);
          return;
        }

        console.log('ゲーム開始成功');
        console.log('プレイヤー:', result.players.map(p => ({ name: p.name, role: p.role, team: p.team })));

        callback({ success: true });

        // 各プレイヤーに個別に役職を通知
        result.players.forEach(player => {
          console.log(`役職通知: ${player.name} -> ${player.role} (${player.team})`);
          io.to(player.id).emit('role-assigned', {
            role: player.role,
            team: player.team
          });
        });

        // ゲーム開始を全員に通知
        io.to(roomId).emit('game-started', {
          game: result.game,
          players: result.players.map(p => ({
            id: p.id,
            name: p.name,
            isAlive: p.isAlive
          }))
        });

        // phase-changedはstartDayPhaseから送信されるので、ここでは送信しない
      } catch (error) {
        console.error('ゲーム開始エラー:', error);
        callback({ success: false, error: error.message });
      }
    });

    // 投票
    socket.on('vote', (data, callback) => {
      try {
        const { roomId, targetId } = data;
        const success = gameManager.vote(roomId, socket.id, targetId);

        if (!success) {
          callback({ success: false, error: '投票に失敗しました' });
          return;
        }

        callback({ success: true });

        // 投票したことを通知（誰に投票したかは秘密）
        io.to(roomId).emit('vote-cast', {
          voterId: socket.id
        });
      } catch (error) {
        console.error('投票エラー:', error);
        callback({ success: false, error: error.message });
      }
    });

    // 夜の行動
    socket.on('night-action', (data, callback) => {
      try {
        const { roomId, action } = data;
        const result = gameManager.nightAction(roomId, socket.id, action);

        callback(result);

        if (result.success) {
          // 行動を実行したことを通知
          socket.emit('action-confirmed', {
            action: action.type
          });
        }
      } catch (error) {
        console.error('夜の行動エラー:', error);
        callback({ success: false, error: error.message });
      }
    });

    // ホストによるフェーズ強制進行
    socket.on('force-next-phase', (data, callback) => {
      try {
        const { roomId } = data;
        console.log(`フェーズ強制進行リクエスト: ${roomId} from ${socket.id}`);

        const result = gameManager.forceNextPhase(roomId, socket.id);
        callback(result);

        if (result.success) {
          // 強制進行したことを全員に通知
          io.to(roomId).emit('phase-forced', {
            message: result.message
          });
        }
      } catch (error) {
        console.error('フェーズ強制進行エラー:', error);
        callback({ success: false, error: error.message });
      }
    });

    // ゲーム進行状況の取得
    socket.on('get-game-progress', (data, callback) => {
      try {
        const { roomId } = data;
        const progress = gameManager.getGameProgress(roomId);
        callback({ success: true, progress });
      } catch (error) {
        console.error('進行状況取得エラー:', error);
        callback({ success: false, error: error.message });
      }
    });

    // ゲームチャットメッセージ（チャットタブ対応版）
    socket.on('game-chat-message', (data) => {
      try {
        const { roomId, message, type } = data;
        console.log(`ゲームチャット受信: ${socket.id}, type: ${type}, message: ${message}`);

        const room = gameManager.getRoom(roomId);

        if (!room) {
          console.error('ルームが見つかりません:', roomId);
          return;
        }

        // プレイヤーIDの検索（socket.idが変更されている可能性を考慮）
        // 1. まず現在のsocket.idで検索
        let player = room.players.find(p => p.id === socket.id);

        // 2. 見つからない場合は、過去のsocket.id（切断・再接続）かもしれないので、
        //    roomIdに関連付けられたすべてのプレイヤーから、このソケットが持っているセッション情報を探す必要も...
        //    本来はGameManagerで管理すべきだが、ここでは簡易的に「見つからない場合はエラー」とする
        if (!player) {
          console.error('プレイヤーが見つかりません:', socket.id);
          // 再接続時などにIDが変わっている場合、名前検索などで救済するロジックが必要だが、
          // get-game-stateでID更新されているはずなので、ここではエラーログのみ
          return;
        }

        console.log(`送信者: ${player.name}`);

        // 人狼チャット（夜のみ、人狼のみ）
        if (type === 'werewolf') {
          const game = gameManager.getGame(roomId);
          if (game) {
            // 人狼チャットは生存している人狼のみが見える、かつ、自分が人狼でなければならない
            // ※仕様によっては「死んだ人狼」が見えるかどうか変わるが、ここでは「生存・死亡問わず人狼チームなら見える」とする
            if (player.team === 'impostor') {
              console.log('人狼チャット送信');
              room.players
                .filter(p => p.team === 'impostor')
                .forEach(p => {
                  // チャットタイプ 'werewolf' でクライアントに送信
                  io.to(p.id).emit('chat-message', {
                    playerId: socket.id,
                    playerName: player.name,
                    message,
                    type: 'werewolf',
                    timestamp: Date.now()
                  });
                });
            } else {
              console.log('人狼チャット送信権限がありません:', player.team);
            }
          }
        } else {
          // 通常チャット
          console.log('通常チャット送信 -> ルーム:', roomId);
          io.to(roomId).emit('chat-message', {
            playerId: socket.id,
            playerName: player.name,
            message,
            type: 'normal',
            timestamp: Date.now()
          });
        }
      } catch (error) {
        console.error('ゲームチャットエラー:', error);
      }
    });

    // 以前のチャットメッセージ（互換性のため残すが、game-chat-message推奨）
    socket.on('chat-message', (data) => {
      try {
        const { roomId, message, type } = data;
        // 中身は同じロジックだが、gameManager経由でなく直接emitしていた古いコード
        // ここでの処理は game-chat-message と重複するので、メンテナンス性を考えて
        // 内部で同じ関数を呼ぶようにリファクタリングするのがベストだが、
        // 今回は単純にログを出して game-chat-message と同じ処理を走らせるか、
        // 既存のコードをそのままにしておく（ロビーチャット用に使われている可能性がある）

        console.log(`チャットメッセージ受信(旧): ${socket.id}`);
        // ... (既存の処理)
        const room = gameManager.getRoom(roomId);
        if (!room) return;
        const player = room.players.find(p => p.id === socket.id);
        if (!player) return;

        // ロビーチャットとして処理（常に全体送信）
        io.to(roomId).emit('chat-message', {
          playerId: socket.id,
          playerName: player.name,
          message,
          type: 'normal',
          timestamp: Date.now()
        });
      } catch (error) {
        console.error('チャットエラー:', error);
      }
    });

    // ルームリスト取得
    socket.on('get-room-list', (callback) => {
      try {
        const rooms = gameManager.getRoomList();
        callback({ success: true, rooms });
      } catch (error) {
        console.error('ルームリスト取得エラー:', error);
        callback({ success: false, error: error.message });
      }
    });

    // ルーム情報取得（再接続用）
    socket.on('get-room-info', (data, callback) => {
      try {
        const { roomId } = data;
        console.log(`ルーム情報取得リクエスト: ${roomId} from ${socket.id}`);

        const room = gameManager.getRoom(roomId);

        if (!room) {
          console.log(`ルーム ${roomId} が見つかりません`);
          callback({ success: false, error: 'ルームが見つかりません' });
          return;
        }

        console.log(`ルーム情報: プレイヤー数=${room.players.length}`);
        console.log('プレイヤーリスト:', room.players.map(p => ({ id: p.id, name: p.name, disconnected: p.disconnected })));

        // Socket.IOのルームに必ず参加（重要！）
        socket.join(roomId);
        console.log(`Socket.IOルームに参加: ${roomId} (${socket.id})`);

        // 切断中のプレイヤーを探して再接続
        const disconnectedPlayer = room.players.find(p => p.disconnected);
        if (disconnectedPlayer) {
          console.log(`切断中のプレイヤー発見: ${disconnectedPlayer.name}, 再接続処理実行`);

          // プレイヤーIDを更新
          disconnectedPlayer.id = socket.id;
          disconnectedPlayer.disconnected = false;
          delete disconnectedPlayer.disconnectTime;

          console.log(`再接続完了: ${disconnectedPlayer.name} (${socket.id})`);
        }

        callback({
          success: true,
          room,
          players: room.players.filter(p => !p.disconnected)
        });

        // 全員に更新を通知
        io.to(roomId).emit('room-updated', {
          room,
          players: room.players.filter(p => !p.disconnected)
        });
      } catch (error) {
        console.error('ルーム情報取得エラー:', error);
        callback({ success: false, error: error.message });
      }
    });

    // ゲーム状態取得（ゲーム画面用）
    socket.on('get-game-state', (data, callback) => {
      try {
        const { roomId, playerName } = data;

        console.log(`ゲーム状態取得リクエスト: ${roomId} from ${socket.id}, name: ${playerName}`);

        const room = gameManager.getRoom(roomId);
        const game = gameManager.getGame(roomId);

        if (!room || !game) {
          callback({ success: false, error: 'ゲームが見つかりません' });
          return;
        }

        // Socket.IOのルームに参加
        socket.join(roomId);
        console.log(`ゲーム: Socket.IOルームに参加: ${roomId} (${socket.id})`);

        // プレイヤーを探す
        // 1. Socket IDで検索
        let myPlayer = room.players.find(p => p.id === socket.id);

        // 2. 見つからない場合は名前で検索
        if (!myPlayer && playerName) {
          myPlayer = room.players.find(p => p.name === playerName);
          if (myPlayer) {
            console.log(`名前でプレイヤー発見: ${myPlayer.name}, IDを更新 (${myPlayer.id} -> ${socket.id})`);
            myPlayer.id = socket.id;
            myPlayer.disconnected = false;
            delete myPlayer.disconnectTime;
          }
        }

        // 3. それでも見つからない場合は切断中のプレイヤーから取る
        if (!myPlayer) {
          const disconnectedPlayer = room.players.find(p => p.disconnected);
          if (disconnectedPlayer) {
            console.log(`切断中のプレイヤーに割り当て: ${disconnectedPlayer.name} (${disconnectedPlayer.id} -> ${socket.id})`);
            disconnectedPlayer.id = socket.id;
            disconnectedPlayer.disconnected = false;
            delete disconnectedPlayer.disconnectTime;
            myPlayer = disconnectedPlayer;
          }
        }

        console.log(`自分のプレイヤー検索結果: ${socket.id}`);
        console.log(`見つかったプレイヤー:`, myPlayer ? { name: myPlayer.name, role: myPlayer.role } : 'なし');

        if (!myPlayer) {
          console.error('自分のプレイヤーが見つかりません！');
          console.error('全プレイヤー:', room.players.map(p => ({ id: p.id, name: p.name, disconnected: p.disconnected })));
        }

        callback({
          success: true,
          game: {
            phase: game.phase,
            dayCount: game.dayCount
          },
          myRole: myPlayer ? {
            role: myPlayer.role,
            team: myPlayer.team,
            isAlive: myPlayer.isAlive !== false  // 生存状態を追加
          } : null,
          players: room.players.map(p => ({
            id: p.id,
            name: p.name,
            isAlive: p.isAlive !== false,
            role: p.id === socket.id ? p.role : undefined
          })),
          isHost: room.hostId === socket.id  // ホストかどうか
        });

        console.log(`ゲーム状態送信: phase=${game.phase}, day=${game.dayCount}, myRole=${myPlayer?.role || 'なし'}`);
      } catch (error) {
        console.error('ゲーム状態取得エラー:', error);
        callback({ success: false, error: error.message });
      }
    });

    // 切断処理
    socket.on('disconnect', () => {
      console.log(`ユーザー切断: ${socket.id}`);

      try {
        const result = gameManager.leaveRoom(socket.id);

        if (result && result.room) {
          // ルーム内の全員に退出を通知
          io.to(result.player.roomId).emit('player-left', {
            playerId: socket.id,
            playerName: result.player.name
          });

          // ルーム更新を通知
          io.to(result.player.roomId).emit('room-updated', {
            room: result.room,
            players: result.room.players
          });
        }
      } catch (error) {
        console.error('切断処理エラー:', error);
      }
    });
  });
}

module.exports = initializeSocket;