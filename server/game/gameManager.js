// gameManager.js - ゲーム全体の管理

const storage = require('./storage');
const roleLogic = require('./roleLogic');
const { v4: uuidv4 } = require('uuid');

class GameManager {
  constructor() {
    this.phaseTimers = new Map(); // roomId -> timerId
  }

  // ルーム作成
  createRoom(hostSocketId, hostName) {
    const roomId = this.generateRoomId();
    const room = storage.createRoom(roomId, hostSocketId, hostName);
    storage.addPlayer(hostSocketId, roomId, hostName);
    return room;
  }

  // ルームに参加
  joinRoom(socketId, roomId, playerName) {
    const room = storage.getRoom(roomId);
    if (!room) {
      return { success: false, error: 'ルームが見つかりません' };
    }

    if (room.status === 'playing') {
      return { success: false, error: 'ゲーム進行中です' };
    }

    if (room.players.length >= room.config.maxPlayers) {
      return { success: false, error: 'ルームが満員です' };
    }

    const player = storage.addPlayer(socketId, roomId, playerName);
    return { success: true, room, player };
  }

  // ルームから退出
  leaveRoom(socketId) {
    const player = storage.removePlayer(socketId);
    if (!player) return null;

    const room = storage.getRoom(player.roomId);

    // ゲーム中に退出した場合の処理
    if (room && room.status === 'playing') {
      const game = storage.getGame(player.roomId);
      if (game) {
        // プレイヤーを死亡扱いにする
        const gamePlayer = room.players.find(p => p.id === socketId);
        if (gamePlayer) {
          gamePlayer.isAlive = false;
          storage.addHistory(player.roomId, {
            type: 'disconnect',
            playerId: socketId,
            playerName: player.name
          });
        }
      }
    }

    return { player, room };
  }

  // ルーム設定を更新
  updateRoomConfig(roomId, config) {
    return storage.updateRoomConfig(roomId, config);
  }

  // ゲーム開始
  startGame(roomId) {
    const room = storage.getRoom(roomId);
    if (!room) {
      return { success: false, error: 'ルームが見つかりません' };
    }

    if (room.players.length < 4) {
      return { success: false, error: '最低4人のプレイヤーが必要です' };
    }

    console.log('ゲーム開始前:', room.players.map(p => ({ id: p.id, name: p.name })));
    console.log('役職設定:', room.config.roles);

    // 役職が設定されていない場合はエラー
    const totalRoles = Object.values(room.config.roles).reduce((sum, count) => sum + count, 0);
    if (totalRoles === 0) {
      return { success: false, error: '役職を設定してください。「設定を保存」ボタンを押してから、ゲームを開始してください。' };
    }

    if (totalRoles !== room.players.length) {
      return { success: false, error: `役職の総数(${totalRoles})がプレイヤー数(${room.players.length})と一致しません。` };
    }

    // 役職を割り当て（room.playersを直接更新）
    room.players = roleLogic.assignRoles(room.players, room.config.roles);

    console.log('役職割り当て後:', room.players.map(p => ({
      id: p.id,
      name: p.name,
      role: p.role,
      team: p.team
    })));

    // ゲーム状態を作成
    const game = storage.createGame(roomId, room.config.roles);
    room.status = 'playing';

    // 最初は昼フェーズから開始
    this.startDayPhase(roomId);

    return {
      success: true,
      game,
      players: room.players.map(p => ({
        id: p.id,
        name: p.name,
        role: p.role,
        team: p.team,
        isAlive: p.isAlive
      }))
    };
  }

  // 昼フェーズ開始
  // 昼フェーズ開始
  startDayPhase(roomId) {
    console.log(`★★★ startDayPhase 開始: Room ${roomId} ★★★`);
    try {
      const room = storage.getRoom(roomId);
      const game = storage.getGame(roomId);
      if (!room || !game) {
        console.error('❌ startDayPhase: room または game が見つかりません');
        return;
      }

      // DayCountの更新と夜のアクションクリア（フェーズ更新はしない）
      if (game.dayCount > 1 || game.phase === 'night') {
        game.dayCount++;
        game.nightActions.clear();
      } else {
        // ゲーム開始時
        // 何もしない（dayCount=1のまま）
      }

      console.log(`昼フェーズ開始: Day ${game.dayCount}, Room ${roomId}`);

      // 前の夜の行動結果を処理
      if (game.dayCount > 1) {
        try {
          const nightResults = roleLogic.processNightActions(roomId);

          // 死亡者を通知
          const deaths = storage.getGame(roomId).history
            .filter(h => h.day === game.dayCount - 1 && h.phase === 'night' && h.type === 'death');

          // ねずみの公開
          if (nightResults && nightResults.investigations) {
            nightResults.investigations
              .filter(inv => inv.type === 'nezumi')
              .forEach(inv => {
                storage.addHistory(roomId, {
                  type: 'nezumi_reveal',
                  playerId: inv.investigatorId
                });

                // クライアントへ通知（演出用）
                if (this.io) {
                  this.io.to(roomId).emit('nezumi-reveal', {
                    playerId: inv.investigatorId
                  });
                }
              });
          }
        } catch (nightError) {
          console.error('❌ 夜の行動処理でエラー:', nightError);
          // 夜の処理エラーは続行可能とする
        }
      }

      // 勝利条件チェック
      try {
        const victory = roleLogic.checkVictory(roomId);
        if (victory) {
          this.endGame(roomId, victory);
          return;
        }
      } catch (victoryError) {
        console.error('❌ 勝利条件チェックでエラー:', victoryError);
        // 続行
      }

      // 議論時間をスキップして直接投票フェーズへ移行
      console.log('✅ startDayPhase の最後に到達しました');
      console.log('投票フェーズを呼び出します');
      this.startVotingPhase(roomId); // 即座に投票フェーズへ

    } catch (error) {
      console.error('❌ startDayPhase 全体で致命的エラー:', error);
      console.error(error.stack);

      // エラーが発生しても、可能な限りゲームを進行させる（投票フェーズへ強制移行）
      console.log('⚠️ エラー発生のため、強制的に投票フェーズへ移行を試みます');
      try {
        this.startVotingPhase(roomId);
      } catch (forceError) {
        console.error('❌ 強制投票フェーズ移行も失敗:', forceError);
      }
    }
  }

  // 投票フェーズ開始
  startVotingPhase(roomId) {
    const room = storage.getRoom(roomId);
    const game = storage.getGame(roomId);
    if (!room || !game) return;

    console.log(`投票フェーズ開始: Room ${roomId}`);

    // フェーズを 'voting' に設定（重要！）
    game.phase = 'voting';

    storage.addHistory(roomId, {
      type: 'phase_change',
      phase: 'voting'
    });

    // タイマーなしモード：全員投票で自動進行
    // クライアントに通知（timeLimit: 0 でタイマーなし）
    console.log(`★★★ voting-startedイベント送信: roomId=${roomId}, タイマーなしモード ★★★`);
    this.emitToRoom(roomId, 'voting-started', {
      timeLimit: 0  // 0 = タイマーなし
    });
  }

  // 投票処理
  processVoting(roomId) {
    console.log(`投票処理開始: Room ${roomId}`);
    try {
      const game = storage.getGame(roomId);

      // 投票処理中フェーズに変更
      if (game) {
        // game.phase = 'day'; // dayに戻すと議論フェーズが表示される恐れがあるのでvotingのままにする
      }

      const voteResult = roleLogic.processVotes(roomId);

      // クライアントに投票結果を通知
      console.log('投票結果通知を送信します...');
      this.emitToRoom(roomId, 'vote-result', {
        exiled: voteResult.exiled,
        votes: voteResult.votes,
        voteCounts: Object.fromEntries(voteResult.voteCounts)
      });
      console.log('投票結果通知完了、勝利条件チェックへ進みます');

      // 勝利条件チェック
      try {
        console.log('勝利条件チェック開始');
        const victory = roleLogic.checkVictory(roomId);
        console.log('勝利条件チェック完了:', victory);

        if (victory) {
          console.log('勝敗決定: ゲーム終了処理へ');
          this.endGame(roomId, victory);
          return;
        }
      } catch (victoryError) {
        console.error('❌ 勝利条件チェックでエラー:', victoryError);
        // 勝利判定エラーなら続行
      }

      // 夜フェーズへ移行
      console.log('投票処理完了、3秒後に夜フェーズへ移行します');
      setTimeout(() => {
        this.startNightPhase(roomId);
      }, 3000); // 3秒待ってから夜へ

    } catch (error) {
      console.error('❌ processVoting 全体でエラー:', error);
      console.error(error.stack);

      // エラー発生時も進行を止めないように試みる
      console.log('⚠️ エラー発生のため、強制的に夜フェーズへ移行を試みます');
      setTimeout(() => {
        try {
          this.startNightPhase(roomId);
        } catch (e) {
          console.error('❌ 強制夜フェーズ移行も失敗:', e);
        }
      }, 3000);
    }
  }

  // 夜フェーズ開始
  startNightPhase(roomId) {
    const room = storage.getRoom(roomId);
    const game = storage.getGame(roomId);
    if (!room || !game) return;

    storage.updateGamePhase(roomId, 'night');
    console.log(`夜フェーズ開始: Night ${game.dayCount}, Room ${roomId}`);

    // タイマーなしモード：全員行動で自動進行
    // クライアントに通知（timeLimit: 0 でタイマーなし）
    console.log(`★★★ phase-changedイベント送信: roomId=${roomId}, phase=night, タイマーなしモード ★★★`);
    this.emitToRoom(roomId, 'phase-changed', {
      phase: 'night',
      dayCount: game.dayCount,
      timeLimit: 0  // 0 = タイマーなし
    });
  }

  // 夜の行動処理
  processNightActions(roomId) {
    console.log(`★★★ 夜の行動処理開始: Room ${roomId} ★★★`);
    const results = roleLogic.processNightActions(roomId);
    console.log('夜の行動結果:', results);

    // 復活したプレイヤーを死亡結果から除外
    const actualDeaths = results.deaths.filter(d => !results.revived.some(rid => String(rid) === String(d.targetId)));

    // 全員に死亡結果を通知
    this.emitToRoom(roomId, 'night-results', {
      deaths: actualDeaths.map(d => ({ targetId: d.targetId, type: d.type })),
      revived: results.revived || []
    });

    // 調査結果を個別のプレイヤーに通知
    if (results.investigations && results.investigations.length > 0) {
      const room = storage.getRoom(roomId);
      results.investigations.forEach(inv => {
        const investigator = room.players.find(p => p.id === inv.investigatorId);
        if (investigator) {
          console.log(`調査結果を ${investigator.name} に送信:`, inv);
          this.io.to(inv.investigatorId).emit('investigation-result', {
            type: inv.type,
            targetId: inv.targetId,
            result: inv.result
          });
        }
      });
    }

    // ドクター・ポリス・トラッパーの相手への通知
    const room = storage.getRoom(roomId);
    if (room) {
      // ドクターの来訪通知
      results.protections.forEach(targetId => {
        const target = room.players.find(p => p.id === targetId);
        if (target) {
          const visitors = results.visits.get(targetId) || [];
          visitors.forEach(visitorId => {
            const visitor = room.players.find(p => p.id === visitorId);
            if (visitor && visitor.displayRole === 'ドクター') {
              console.log(`ドクターの来訪を ${target.name} に通知`);
              this.io.to(targetId).emit('visitor-notification', {
                type: 'doctor',
                visitorName: '誰か' // 名前は伏せる
              });
            }
          });
        }
      });

      // ポリスの阻止通知
      results.blocks.forEach(targetId => {
        const target = room.players.find(p => p.id === targetId);
        if (target) {
          const visitors = results.visits.get(targetId) || [];
          visitors.forEach(visitorId => {
            const visitor = room.players.find(p => p.id === visitorId);
            if (visitor && visitor.displayRole === 'ポリス') {
              console.log(`ポリスの阻止を ${target.name} に通知`);
              this.io.to(targetId).emit('visitor-notification', {
                type: 'police',
                visitorName: visitor.name,
                blocked: true
              });
            }
          });
        }
      });

      // トラッパーの罠通知（罠にかかった訪問者に通知）
      results.traps.forEach(targetId => {
        const target = room.players.find(p => p.id === targetId);
        if (target) {
          // 罠にかかった訪問者を探す
          const visitors = results.visits.get(targetId) || [];
          visitors.forEach(visitorId => {
            const visitor = room.players.find(p => p.id === visitorId);
            if (visitor && visitor.displayRole !== 'トラッパー' && visitor.displayRole !== 'シリアルキラー') {
              console.log(`トラッパーの罠にかかったことを ${visitor.name} に通知`);
              this.io.to(visitorId).emit('visitor-notification', {
                type: 'trapper',
                trapped: true,
                targetName: target.name
              });
            }
          });
        }
      });
    }

    console.log('3秒後に昼フェーズへ移行します...');

    // 昼フェーズへ移行（dayCountは昼フェーズで増える）
    setTimeout(() => {
      console.log('★★★ 昼フェーズへ移行 ★★★');
      this.startDayPhase(roomId);
    }, 3000); // 3秒待ってから昼へ
  }

  // 投票
  vote(roomId, playerId, targetId) {
    const room = storage.getRoom(roomId);
    const game = storage.getGame(roomId);
    if (!room || !game) return false;

    // 投票フェーズでのみ投票可能
    if (game.phase !== 'voting') {
      console.log(`投票拒否: 現在のフェーズは ${game.phase} です`);
      return false;
    }

    const player = room.players.find(p => p.id === playerId);
    if (!player || player.isAlive === false) return false;

    storage.addVote(roomId, playerId, targetId);
    console.log(`投票: ${player.name} -> ${targetId === 'skip' ? 'スキップ' : '誰か'}`);

    // 全員投票したかチェック
    const alivePlayers = room.players.filter(p => p.isAlive !== false);
    const voteCount = game.votes.size;
    console.log(`投票状況: ${voteCount}/${alivePlayers.length}`);

    // 投票状況をリアルタイムで通知
    this.emitToRoom(roomId, 'vote-progress', {
      voted: voteCount,
      total: alivePlayers.length
    });

    if (voteCount === alivePlayers.length) {
      console.log('★★★ 全員投票完了！即座に投票処理を実行 ★★★');
      // タイマーをキャンセル
      this.clearPhaseTimer(roomId);
      // 即座に投票処理
      setTimeout(() => {
        this.processVoting(roomId);
      }, 500);
    }

    return true;
  }

  // 夜の行動
  nightAction(roomId, playerId, action) {
    const room = storage.getRoom(roomId);
    const game = storage.getGame(roomId);
    if (!room || !game) return { success: false, error: 'ゲームが見つかりません' };

    if (game.phase !== 'night') {
      return { success: false, error: '夜フェーズではありません' };
    }

    const player = room.players.find(p => p.id === playerId);
    if (!player || !player.isAlive) {
      return { success: false, error: 'プレイヤーが無効です' };
    }

    // 能力使用回数チェック（roleDataが存在する場合のみ）
    const roleData = roleLogic.allRoles[player.displayRole];
    // スキップの場合は回数を消費しない
    if (roleData && roleData.usageLimit !== null && action.targetId) {
      const used = storage.getAbilityUsage(roomId, playerId);
      if (used >= roleData.usageLimit) {
        return { success: false, error: '能力の使用回数が上限に達しています' };
      }
      storage.incrementAbilityUsage(roomId, playerId);
    }

    // 連続使用制限チェック（ドクター、ポリス）
    if (roleData && roleData.consecutiveBlock) {
      const lastTarget = game[`${roleData.id}LastTarget`]?.get(playerId);
      if (lastTarget === action.targetId) {
        return { success: false, error: '同じプレイヤーに連続で使用できません' };
      }
    }

    storage.addNightAction(roomId, playerId, action);

    // 全員行動したかチェック
    const alivePlayers = room.players.filter(p => p.isAlive !== false);
    const actionCount = game.nightActions.size;
    console.log(`夜の行動状況: ${actionCount}/${alivePlayers.length}`);

    // 行動状況をリアルタイムで通知
    this.emitToRoom(roomId, 'action-progress', {
      acted: actionCount,
      total: alivePlayers.length
    });

    if (actionCount === alivePlayers.length) {
      console.log('★★★ 全員行動完了！即座に夜の処理を実行 ★★★');
      // タイマーをキャンセル
      this.clearPhaseTimer(roomId);
      // 即座に処理
      setTimeout(() => {
        this.processNightActions(roomId);
      }, 500);
    }

    return { success: true };
  }

  // ゲーム終了
  endGame(roomId, victory) {
    const room = storage.getRoom(roomId);
    if (!room) return;

    room.status = 'finished';
    this.clearPhaseTimer(roomId);

    storage.addHistory(roomId, {
      type: 'game_end',
      winner: victory.winner,
      reason: victory.reason
    });

    console.log(`★★★ ゲーム終了: Room ${roomId}, Winner: ${victory.winner} ★★★`);
    this.emitToRoom(roomId, 'game-end', {
      winner: victory.winner,
      reason: victory.reason,
      winnerId: victory.winnerId // 個人勝利の場合
    });

    return victory;
  }

  // ホストによるフェーズ強制進行
  forceNextPhase(roomId, playerId) {
    const room = storage.getRoom(roomId);
    const game = storage.getGame(roomId);
    if (!room || !game) return { success: false, error: 'ゲームが見つかりません' };

    // ホストのみ実行可能
    if (room.hostId !== playerId) {
      return { success: false, error: 'ホストのみがフェーズを進めることができます' };
    }

    console.log(`★★★ ホストによる強制進行: Room ${roomId}, 現在のフェーズ: ${game.phase} ★★★`);

    // タイマーをクリア
    this.clearPhaseTimer(roomId);

    // 現在のフェーズに応じて次のフェーズへ
    if (game.phase === 'day' || game.phase === 'voting') {
      // 投票処理を実行（投票していない人はスキップ扱い）
      setTimeout(() => {
        this.processVoting(roomId);
      }, 100);
      return { success: true, message: '投票フェーズを終了しました' };
    } else if (game.phase === 'night') {
      // 夜の行動処理を実行
      setTimeout(() => {
        this.processNightActions(roomId);
      }, 100);
      return { success: true, message: '夜フェーズを終了しました' };
    }

    return { success: false, error: '現在のフェーズでは強制進行できません' };
  }

  // ゲームの進行状況を取得
  getGameProgress(roomId) {
    const room = storage.getRoom(roomId);
    const game = storage.getGame(roomId);
    if (!room || !game) return null;

    const alivePlayers = room.players.filter(p => p.isAlive !== false);

    if (game.phase === 'day') {
      return {
        phase: 'voting',
        acted: game.votes.size,
        total: alivePlayers.length
      };
    } else if (game.phase === 'night') {
      return {
        phase: 'night',
        acted: game.nightActions.size,
        total: alivePlayers.length
      };
    }

    return null;
  }

  // フェーズタイマー開始
  startPhaseTimer(roomId, seconds, callback) {
    // 既存のタイマーをクリア
    this.clearPhaseTimer(roomId);

    console.log(`タイマー開始: ${roomId}, ${seconds}秒後にコールバック実行`);
    const timerId = setTimeout(() => {
      console.log(`タイマーコールバック実行: ${roomId}`);
      callback();
    }, seconds * 1000);
    this.phaseTimers.set(roomId, timerId);
  }

  clearPhaseTimer(roomId) {
    const timerId = this.phaseTimers.get(roomId);
    if (timerId) {
      clearTimeout(timerId);
      this.phaseTimers.delete(roomId);
      console.log(`タイマークリア: ${roomId}`);
    }
  }

  // ユーティリティ
  generateRoomId() {
    return Math.random().toString(36).substring(2, 8).toUpperCase();
  }

  getRoomList() {
    return storage.getRoomList();
  }

  getRoom(roomId) {
    return storage.getRoom(roomId);
  }

  getGame(roomId) {
    return storage.getGame(roomId);
  }

  // Socket.IOへのイベント送信用（socket.jsから設定される）
  emitToRoom(roomId, event, data) {
    console.log(`emitToRoom: ${roomId}, event: ${event}`, data);
    if (this.io) {
      this.io.to(roomId).emit(event, data);
      console.log('イベント送信成功');
    } else {
      console.error('IO未設定！');
    }
  }

  setIO(io) {
    this.io = io;
    console.log('GameManagerにIO設定完了');
  }
}

module.exports = new GameManager();