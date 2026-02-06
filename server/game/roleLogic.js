// roleLogic.js - 役職の能力処理

const fs = require('fs');
const path = require('path');
const storage = require('./storage');

// 役職データを読み込み（キャッシュせず毎回読むか、あるいはrequire時に一回）
// ここでは簡易的に同期読み込み
const rolesData = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../config/roles.json'), 'utf8')
);

class RoleLogic {
  constructor() {
    this.allRoles = this.flattenRoles();
  }

  // 役職データを平坦化
  flattenRoles() {
    const roles = {};
    Object.values(rolesData).forEach(category => {
      Object.entries(category).forEach(([name, data]) => {
        roles[name] = data;
      });
    });
    return roles;
  }

  // 役職を割り当て
  assignRoles(players, roleConfig) {
    console.log('assignRoles呼び出し:', players.length, roleConfig);
    const assignedPlayers = [...players];
    const assignments = [];

    Object.entries(roleConfig).forEach(([key, count]) => {
      if (key.endsWith('_random') && count > 0) {
        const category = key.replace('_random', '');
        for (let i = 0; i < count; i++) {
          if (assignedPlayers.length === 0) break;
          const roleName = this.getRandomRoleFromCategory(category);
          this.assignSingleRole(assignedPlayers, roleName, assignments);
        }
      } else if (count > 0) {
        let roleName = key;
        let forceTeam = null;
        if (key.includes('_')) {
          const parts = key.split('_');
          const prefix = parts[0];
          const id = parts[1];
          if (['innocent', 'impostor'].includes(prefix)) {
            const foundRoleName = Object.keys(this.allRoles).find(name => this.allRoles[name].id === id);
            if (foundRoleName) {
              roleName = foundRoleName;
              forceTeam = prefix;
            }
          }
        }
        for (let i = 0; i < count; i++) {
          if (assignedPlayers.length === 0) break;
          this.assignSingleRole(assignedPlayers, roleName, assignments, forceTeam);
        }
      }
    });
    return assignments;
  }

  // 単一役職割り当て
  assignSingleRole(assignedPlayers, roleName, assignments, forceTeam = null) {
    const randomIndex = Math.floor(Math.random() * assignedPlayers.length);
    const player = assignedPlayers.splice(randomIndex, 1)[0];
    const roleData = this.allRoles[roleName];

    if (!roleData) {
      // フォールバック
      player.realRole = 'バカ';
      player.displayRole = 'バカ';
      player.role = 'バカ';
      player.team = 'innocent';
      player.isBaka = false;
      assignments.push(player);
      return;
    }

    let isBaka = false;
    let displayRole = roleName;

    // バカ処理
    if (roleName === 'バカ') {
      isBaka = true;
      // イノセント役職からランダムに偽装
      const innocentRoles = Object.entries(this.allRoles)
        .filter(([name, data]) => data.team === 'innocent' && name !== 'バカ')
        .map(([name]) => name);

      if (innocentRoles.length > 0) {
        displayRole = innocentRoles[Math.floor(Math.random() * innocentRoles.length)];
      } else {
        displayRole = '市民';
      }
      player.realRole = 'バカ';
      player.displayRole = displayRole;
      player.isBaka = true;
      player.team = 'innocent';
      console.log(`    バカ → 偽装役職: ${displayRole}`);
    } else if (roleData.canBecomeBaka && Math.random() < 0.05) {
      isBaka = true;
      player.realRole = 'バカ';
      player.displayRole = roleName;
      player.isBaka = true;
      console.log(`    ${roleName} → バカに変換`);
    } else {
      player.realRole = roleName;
      player.displayRole = roleName;
      player.isBaka = false;
    }

    player.role = player.displayRole;

    if (player.isBaka) {
      player.team = 'innocent';
    } else if (forceTeam) {
      player.team = forceTeam;
    } else {
      player.team = roleData.team === 'both'
        ? (Math.random() < 0.5 ? 'innocent' : 'impostor')
        : roleData.team;
    }

    assignments.push(player);
  }

  getRandomRoleFromCategory(category) {
    const candidates = Object.entries(this.allRoles)
      .filter(([name, data]) => {
        if (category === 'both') return data.team === 'both';
        if (category === 'innocent') return data.team === 'innocent';
        if (category === 'impostor') return data.team === 'impostor';
        if (category === 'neutral') return data.team === 'neutral';
        return false;
      })
      .map(([name]) => name);

    if (candidates.length === 0) return 'バカ';
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  // 夜のアクション処理（メインロジック）
  processNightActions(roomId) {
    const game = storage.getGame(roomId);
    const room = storage.getRoom(roomId);
    if (!game || !room) return;

    if (!game.nezumiUsed) game.nezumiUsed = new Set();
    if (!game.provokerUsedCount) game.provokerUsedCount = new Map();

    const actions = Array.from(game.nightActions.entries()); // [playerId, action]
    const results = {
      deaths: [],
      protections: [],
      blocks: [],
      traps: [],
      visits: new Map(), // targetId -> [visitorIds]
      investigations: [],
      notices: [] // { targetId, type, message }
    };

    room.players.forEach(p => results.visits.set(p.id, []));

    // Phase 1: 妨害役職の先行評価 (ポリス・トラッパー)
    const blockedPlayers = new Set();
    const trappedHouses = new Map();
    const policeResults = new Map();

    // 1-1. ポリスとトラッパーの抽出
    actions.forEach(([playerId, action]) => {
      const player = room.players.find(p => p.id === playerId);
      if (!player || !player.isAlive) return;
      const roleData = this.allRoles[player.displayRole];
      if (!roleData || !action.targetId) return;

      const isFool = player.isBaka;

      if (roleData.id === 'police') {
        const lastTarget = game.policeLastTarget.get(player.id);
        if (lastTarget === action.targetId) {
          results.notices.push({ targetId: player.id, type: 'error', message: '同じ対象を連続で警戒することはできません' });
          return;
        }
        game.policeLastTarget.set(player.id, action.targetId);
        if (!results.visits.has(action.targetId)) results.visits.set(action.targetId, []);
        results.visits.get(action.targetId).push(player.id);

        if (isFool) {
          const isWaiting = Math.random() < 0.5;
          policeResults.set(player.id, { success: false, waiting: isWaiting, isFool: true });
        } else {
          // 特例：ボマー(起爆)、シリアルキラー、魔術師は阻止不可
          const targetAction = game.nightActions.get(action.targetId);
          const targetPlayer = room.players.find(p => p.id === action.targetId);

          const targetRoleData = targetPlayer ? this.allRoles[targetPlayer.displayRole] : null;
          const isTargetImmune = targetPlayer && (
            targetPlayer.displayRole === 'シリアルキラー' ||
            targetPlayer.displayRole === '魔術師'
          );
          const isBomberDetonate = targetAction && targetAction.type === 'detonate';

          if (isBomberDetonate || isTargetImmune) {
            results.notices.push({ targetId: player.id, type: 'warning', message: '対象は制御不能な状態でした（阻止失敗）' });
            policeResults.set(player.id, { success: false, targetId: action.targetId, waiting: false });
          } else {
            blockedPlayers.add(action.targetId);
            results.notices.push({ targetId: action.targetId, type: 'system', message: 'ポリスに行動を阻止されました' });
            policeResults.set(player.id, { success: true, targetId: action.targetId, waiting: false });
          }
        }
      } else if (roleData.id === 'trapper') {
        if (action.targetId === player.id) return; // 自分設置不可

        if (isFool) {
          // バカは設置しない
        } else {
          trappedHouses.set(action.targetId, player.id);
        }
      }
    });

    // 1-2. トラップ発動判定
    const visitorsByHouse = new Map();
    actions.forEach(([visitorId, action]) => {
      if (blockedPlayers.has(visitorId)) return;
      const visitor = room.players.find(p => p.id === visitorId);
      // シリアルキラーと魔術師は罠にかからない
      if (visitor && (visitor.displayRole === 'シリアルキラー' || visitor.displayRole === '魔術師')) return;

      if (action.targetId && trappedHouses.has(action.targetId)) {
        const trapperId = trappedHouses.get(action.targetId);
        if (visitorId !== trapperId) {
          if (!visitorsByHouse.has(action.targetId)) visitorsByHouse.set(action.targetId, []);
          visitorsByHouse.get(action.targetId).push(visitorId);
        }
      }
    });

    visitorsByHouse.forEach((visitors, houseId) => {
      if (visitors.length > 0) {
        const victimId = visitors[Math.floor(Math.random() * visitors.length)];
        blockedPlayers.add(victimId);
        const trapperId = trappedHouses.get(houseId);
        results.notices.push({ targetId: trapperId, type: 'success', message: '誰かが罠にかかりました！' });
        results.notices.push({ targetId: victimId, type: 'error', message: 'トラッパーの罠にかかり行動できませんでした' });

        // 罠にかかった人はvisitsから除外する必要がある（ルックアウト対策）
        // Phase 2実行前なので、まだ結果には反映されていないが、
        // 既にポリス等の処理でvisitsに入っている可能性があるため後でCleanup
      }
    });

    // 1-3. ポリス待ちぼうけ判定
    policeResults.forEach((info, policeId) => {
      if (info.isFool) {
        const msg = info.waiting ? '対象は外出していませんでした（待ちぼうけ）' : '対象の行動を阻止しました！';
        results.notices.push({ targetId: policeId, type: 'info', message: msg });
      } else {
        const targetAction = game.nightActions.get(info.targetId);
        if (!targetAction || !targetAction.targetId) {
          results.notices.push({ targetId: policeId, type: 'info', message: '対象は外出していませんでした（待ちぼうけ）' });
        } else if (info.success) {
          results.notices.push({ targetId: policeId, type: 'success', message: '対象の行動を阻止しました！' });
        }
      }
    });

    // Cleanup: ブロックされたプレイヤーの訪問記録を削除（ルックアウト対策）
    blockedPlayers.forEach(blockedId => {
      results.visits.forEach((visitors, houseId) => {
        const index = visitors.indexOf(blockedId);
        if (index !== -1) {
          visitors.splice(index, 1);
        }
      });
    });

    // Phase 2: アクション実行
    // ポリスとトラッパーは除外して実行
    const actionOrder = [
      'doctor', 'blamer', 'impostor', 'serialkiller', 'bomber', 'magician', 'thief', 'cleaner',
      'nezumi', 'investigator', 'lookout', 'provoker', 'tracker', 'ghost', 'survivor'
    ];

    actionOrder.forEach(roleId => {
      actions.forEach(([playerId, action]) => {
        if (blockedPlayers.has(playerId)) return;
        const player = room.players.find(p => p.id === playerId);
        if (!player || !player.isAlive) return;
        const roleData = this.allRoles[player.displayRole];
        if (roleData && roleData.id === roleId && roleData.id !== 'police' && roleData.id !== 'trapper') {
          this.executeAction(roomId, player, action, results);
        }
      });
    });

    this.applyNightResults(roomId, results);
    return results;
  }

  // 個別アクション実行
  executeAction(roomId, player, action, results) {
    const game = storage.getGame(roomId);
    const room = storage.getRoom(roomId);
    const roleData = this.allRoles[player.displayRole];

    // 訪問記録（シリアルキラー・魔術師以外）
    // 魔術師は「家の中から殺す」ので訪問記録を残さない
    const noVisitRoles = ['serialkiller', 'magician'];
    if (action.targetId && !noVisitRoles.includes(roleData.id)) {
      if (!results.visits.has(action.targetId)) results.visits.set(action.targetId, []);
      results.visits.get(action.targetId).push(player.id);
    }

    // バカ処理
    if (player.isBaka) {
      if (!action.targetId && player.displayRole !== 'サバイバー') return;
      console.log(`バカ(${player.displayRole})のアクション`);

      if (player.displayRole === 'ドクター') {
        game.doctorLastTarget.set(player.id, action.targetId); // 記録のみ
      } else if (player.displayRole === 'ねずみ') {
        const randomRole = this.getRandomRoleFromCategory(Math.random() < 0.5 ? 'innocent' : 'impostor');
        results.investigations.push({
          investigatorId: player.id,
          targetId: action.targetId,
          result: { role: randomRole, team: this.allRoles[randomRole].team },
          type: 'nezumi'
        });
      } else if (player.displayRole === 'インベスティゲーター') {
        const fakeCorrect = this.getRandomRoleFromCategory(Math.random() < 0.5 ? 'innocent' : 'impostor');
        const fakeWrong = this.getRandomWrongRole(fakeCorrect, this.allRoles[fakeCorrect].team);
        results.investigations.push({
          investigatorId: player.id,
          targetId: action.targetId,
          result: { options: [fakeCorrect, fakeWrong] },
          type: 'investigator'
        });
      } else if (player.displayRole === 'ルックアウト') {
        let visitors = [];
        if (Math.random() < 0.7) {
          const otherPlayers = room.players.filter(p => p.id !== action.targetId).map(p => p.id);
          if (otherPlayers.length > 0) {
            visitors.push(otherPlayers[Math.floor(Math.random() * otherPlayers.length)]);
          }
        }
        results.investigations.push({
          investigatorId: player.id,
          targetId: action.targetId,
          result: { visitors },
          type: 'lookout'
        });
      } else if (player.displayRole === '挑発者') {
        // 何もしない
      } else if (player.displayRole === '魔術師') {
        // バカ魔術師: ランダムに成功（自殺）か失敗（何もなし）か
        if (Math.random() < 0.5) {
          results.deaths.push({ targetId: player.id, killerId: player.id, type: 'magician_suicide', canBeProtected: false });
        }
      } else if (player.displayRole === 'シーフ') {
        // バカシーフ: 何もしない
      }
      return;
    }

    // インポスターキル
    if (action.type === 'kill' && player.team === 'impostor' && roleData.id !== 'blamer' && roleData.id !== 'thief') {
      if (action.targetId) {
        results.deaths.push({ targetId: action.targetId, killerId: player.id, type: 'impostor', canBeProtected: true });
      }
      return;
    }

    // 各役職処理
    switch (roleData.id) {
      case 'doctor':
        if (action.targetId) {
          const lastTarget = game.doctorLastTarget.get(player.id);
          if (lastTarget === action.targetId) {
            results.notices.push({ targetId: player.id, type: 'error', message: '同じ対象を連続で守ることはできません' });
            return;
          }
          results.protections.push(action.targetId);
          game.doctorLastTarget.set(player.id, action.targetId);
        }
        break;

      case 'nezumi':
        if (action.targetId) {
          if (game.nezumiUsed && game.nezumiUsed.has(player.id)) {
            // 既に使っている
            return;
          }
          const isTargetDying = results.deaths.some(d => d.targetId === action.targetId);
          if (isTargetDying) {
            results.notices.push({ targetId: player.id, type: 'warning', message: '対象が死亡したため能力は不発でした' });
            return;
          }
          const target = room.players.find(p => p.id === action.targetId);
          if (target) {
            const isCleaned = game.cleanedPlayers.has(action.targetId);
            results.investigations.push({
              investigatorId: player.id,
              targetId: action.targetId,
              result: { role: isCleaned ? '？' : target.displayRole, team: isCleaned ? '？' : target.team },
              type: 'nezumi'
            });
            game.nezumiUsed.add(player.id);
          }
        }
        break;

      case 'investigator':
        if (action.targetId) {
          const target = room.players.find(p => p.id === action.targetId);
          if (target) {
            const isCleaned = game.cleanedPlayers.has(action.targetId);
            let options = ['？', '？'];
            if (!isCleaned) {
              const correctRole = target.displayRole;
              const wrongRole = this.getRandomWrongRole(correctRole, target.team);
              options = [correctRole, wrongRole];
              if (Math.random() < 0.5) options.reverse();
            }
            results.investigations.push({
              investigatorId: player.id,
              targetId: action.targetId,
              result: { options },
              type: 'investigator'
            });
          }
        }
        break;

      case 'lookout':
        if (action.targetId) {
          results.investigations.push({
            investigatorId: player.id,
            targetId: action.targetId,
            result: { visitors: results.visits.get(action.targetId) || [] },
            type: 'lookout'
          });
        }
        break;

      case 'provoker':
        if (action.targetId) {
          const usedCount = game.provokerUsedCount.get(player.id) || 0;
          if (usedCount >= 2) {
            results.notices.push({ targetId: player.id, type: 'error', message: '挑発者の能力はこれ以上使用できません' });
            return;
          }
          const isTargetDying = results.deaths.some(d => d.targetId === action.targetId);
          if (isTargetDying) {
            results.notices.push({ targetId: player.id, type: 'warning', message: '対象が死亡したため挑発能力は不発です' });
            return;
          }
          game.provokerVotes.set(action.targetId, (game.provokerVotes.get(action.targetId) || 0) + 2);
          game.provokerUsedCount.set(player.id, usedCount + 1);
        }
        break;

      case 'blamer': if (action.targetId) results.deaths.push({ targetId: action.targetId, killerId: player.id, type: 'impostor', canBeProtected: true }); break;
      case 'cleaner': if (action.targetId) { results.deaths.push({ targetId: action.targetId, killerId: player.id, type: 'impostor', canBeProtected: true }); game.cleanedPlayers.add(action.targetId); } break;
      case 'serialkiller': if (action.targetId) { results.deaths.push({ targetId: action.targetId, killerId: player.id, type: 'serialkiller', canBeProtected: false }); game.cleanedPlayers.add(action.targetId); } break;
      case 'bomber':
        if (action.type === 'plant' && action.targetId) {
          if (!game.bomberBombs.has(player.id)) game.bomberBombs.set(player.id, new Set());
          game.bomberBombs.get(player.id).add(action.targetId);
        } else if (action.type === 'detonate') {
          const bombs = game.bomberBombs.get(player.id);
          if (bombs) { bombs.forEach(tid => results.deaths.push({ targetId: tid, killerId: player.id, type: 'bomber', canBeProtected: true })); game.bomberBombs.delete(player.id); }
        }
        break;
      case 'magician':
        if (action.targetId && action.guessedRole) {
          const target = room.players.find(p => p.id === action.targetId);
          if (target) {
            let isCorrect = false;
            // 判定ロジック
            if (target.isBaka) {
              // バカの場合は「バカ」と当てる必要がある
              if (action.guessedRole === 'バカ') isCorrect = true;
            } else if (target.team === 'impostor') {
              // インポスターの場合は「インポスター」指定でOK
              if (action.guessedRole === 'インポスター') isCorrect = true;
            } else {
              // その他は役職一致
              if (target.displayRole === action.guessedRole) isCorrect = true;
            }

            if (isCorrect) {
              results.deaths.push({ targetId: action.targetId, killerId: player.id, type: 'magician', canBeProtected: false });
            } else {
              // 失敗：自殺
              results.deaths.push({ targetId: player.id, killerId: player.id, type: 'magician_suicide', canBeProtected: false });
            }
          }
        }
        break;
      case 'thief':
        if (action.targetId) {
          const target = room.players.find(p => p.id === action.targetId);
          if (target) {
            // キルして役職を奪う
            // canBeProtected: true (通常キル扱い？ 仕様には書かれてないが、まあ殺すので防げる余地あり？文脈的に「対象を殺して」なので通常キル準拠)
            results.deaths.push({ targetId: action.targetId, killerId: player.id, type: 'thief', canBeProtected: true });
            // 役職隠蔽
            game.cleanedPlayers.add(action.targetId);
            // 継承予約
            let inheritedRole = target.displayRole;
            // バカの場合はバカを継承
            if (target.isBaka) inheritedRole = 'バカ';

            game.thiefInheritedRole.set(player.id, { role: inheritedRole, team: target.team });
          }
        }
        break;
      case 'ghost': if (action.targetId) game.ghostCandles.set(player.id, action.targetId); break;
      case 'tracker':
        if (action.targetId) {
          const targetAction = game.nightActions.get(action.targetId);
          if (targetAction && targetAction.targetId) {
            results.investigations.push({
              investigatorId: player.id,
              targetId: action.targetId,
              result: { visitedHouse: targetAction.targetId },
              type: 'tracker'
            });
          }
        }
        break;
      case 'survivor':
        if (action.type === 'shield') {
          game.survivorShield.add(player.id);
        }
        break;
    }
  }

  applyNightResults(roomId, results) {
    const room = storage.getRoom(roomId);
    const game = storage.getGame(roomId);
    const revived = [];

    // シーフの役職継承処理
    // 死亡処理の前に行うか後に行うか？
    // ターゲットが死んだら継承成功。もしドクターに守られたら？ -> 「殺して奪います」なので殺せなかったら奪えない。
    // death結果と照合が必要。

    // results.deaths を見て成功したシーフキルを探す
    const thiefKills = results.deaths.filter(d => d.type === 'thief');
    thiefKills.forEach(kill => {
      const thiefId = kill.killerId;
      const targetId = kill.targetId;

      // 守られていないか確認 (applyNightResultsのループ内で行うか、ここで行うか)
      const isProtected = results.protections.some(pid => String(pid) === String(targetId));

      if (!isProtected) {
        // 継承実行
        const inheritance = game.thiefInheritedRole.get(thiefId);
        if (inheritance) {
          const thief = room.players.find(p => p.id === thiefId);
          if (thief && thief.isAlive) {
            thief.displayRole = inheritance.role;
            thief.role = inheritance.role; // roleプロパティも更新
            // チームは奪った役職のものになる
            // ただしインポスターを奪った場合はインポスターになる
            // バカを奪った場合はイノセント？
            // 仕様: 「勝利条件はその奪った役職のものになります」
            if (inheritance.role === 'バカ') {
              thief.team = 'innocent';
              thief.isBaka = true;
            } else {
              thief.team = this.allRoles[inheritance.role].team;
              if (thief.team === 'both') thief.team = inheritance.team; // team継承が必要かも
              // inheritance.team にターゲットのteamが入っているのでそれを使う
              thief.team = inheritance.team;
            }
            storage.addHistory(roomId, { type: 'thief_morph', playerId: thiefId, newRole: inheritance.role });
          }
        }
      }
    });

    results.deaths.forEach(death => {
      const target = room.players.find(p => p.id === death.targetId);
      if (!target || !target.isAlive) return;

      const isProtected = results.protections.some(pid => String(pid) === String(death.targetId));

      if (death.canBeProtected && isProtected) {
        revived.push(death.targetId);
        storage.addHistory(roomId, { type: 'protection', targetId: death.targetId });
        return;
      }

      if (target.displayRole === 'サバイバー' && game.survivorShield.has(target.id)) {
        if (!target.isBaka) {
          revived.push(death.targetId);
          results.notices.push({ targetId: target.id, type: 'success', message: '攻撃を受けましたが、盾で防ぎました！' });
          storage.addHistory(roomId, { type: 'survivor_shield', targetId: death.targetId });
          return;
        }
      }

      if (target.displayRole === 'サバイバー') {
        const lives = game.survivorLives.get(death.targetId) || 3;
        if (lives > 0) {
          game.survivorLives.set(death.targetId, lives - 1);
          storage.addHistory(roomId, { type: 'survivor_revive', targetId: death.targetId, livesLeft: lives - 1 });
          return;
        }
      }

      target.isAlive = false;
      storage.addHistory(roomId, { type: 'death', targetId: death.targetId, killerId: death.killerId, deathType: death.type });
    });

    results.revived = revived;
    game.survivorShield.clear();
    game.thiefInheritedRole.clear();
  }

  processVotes(roomId) {
    const game = storage.getGame(roomId);
    const room = storage.getRoom(roomId);
    if (!game || !room) return null;

    const voteCounts = new Map();
    const alivePlayers = room.players.filter(p => p.isAlive !== false);
    const totalVoters = alivePlayers.length;

    alivePlayers.forEach(player => {
      if (!game.votes.has(player.id)) game.votes.set(player.id, 'skip');
    });

    let hasProvoker = false;
    game.provokerVotes.forEach((count, targetId) => {
      voteCounts.set(targetId, count);
      hasProvoker = true;
    });
    game.provokerVotes.clear();

    game.votes.forEach((targetId, voterId) => {
      if (targetId !== 'skip') {
        const voter = room.players.find(p => p.id === voterId);
        if (voter && voter.isAlive !== false) {
          voteCounts.set(targetId, (voteCounts.get(targetId) || 0) + 1);
        }
      }
    });

    let maxVotes = 0;
    let exiled = null;
    voteCounts.forEach((count, targetId) => {
      if (count > maxVotes) {
        maxVotes = count;
        exiled = targetId;
      }
    });

    let majorityNeeded = Math.floor(totalVoters / 2) + 1;
    if (hasProvoker) majorityNeeded += 2;

    if (maxVotes < majorityNeeded) {
      exiled = null;
      maxVotes = 0;
    } else {
      const topVotees = [];
      voteCounts.forEach((count, targetId) => {
        if (count === maxVotes) topVotees.push(targetId);
      });
      if (topVotees.length > 1) {
        exiled = null;
        maxVotes = 0;
      }
    }

    if (exiled) {
      const target = room.players.find(p => p.id === exiled);
      if (target) {
        target.isAlive = false;
        if (target.displayRole === 'ゴースト') {
          const candleTarget = game.ghostCandles.get(target.id);
          if (candleTarget) {
            const victim = room.players.find(p => p.id === candleTarget);
            if (victim && victim.isAlive) {
              victim.isAlive = false;
              storage.addHistory(roomId, { type: 'ghost_revenge', ghostId: target.id, victimId: candleTarget });

              // ゴーストの勝利フラグを設定
              if (!game.ghostWinners) game.ghostWinners = new Set();
              game.ghostWinners.add(target.id);
              console.log(`ゴースト ${target.name} が復讐に成功し、勝利条件を達成しました`);
            }
          }
        }
        storage.addHistory(roomId, { type: 'exile', targetId: exiled, votes: maxVotes });
      }
    }

    return { exiled, votes: maxVotes, voteCounts };
  }

  checkVictory(roomId) {
    const room = storage.getRoom(roomId);
    const game = storage.getGame(roomId);
    if (!room) return null;

    const alivePlayers = room.players.filter(p => p.isAlive);
    const aliveByTeam = {
      innocent: alivePlayers.filter(p => p.team === 'innocent').length,
      impostor: alivePlayers.filter(p => p.team === 'impostor').length,
      neutral: alivePlayers.filter(p => p.team === 'neutral')
    };

    // ゴーストの勝利チェック（他の勝利と共存可能）
    const ghostWinners = game.ghostWinners ? Array.from(game.ghostWinners) : [];

    // メイン勝利条件
    if (aliveByTeam.impostor >= aliveByTeam.innocent && aliveByTeam.impostor > 0) {
      return { winner: 'impostor', reason: 'インポスターが同数以上になりました', ghostWinners };
    }
    if (aliveByTeam.impostor === 0 && aliveByTeam.neutral.length === 0) {
      return { winner: 'innocent', reason: '敵対勢力を排除しました', ghostWinners };
    }
    for (const neutral of aliveByTeam.neutral) {
      if (['シリアルキラー', 'ボマー', '魔術師'].includes(neutral.displayRole)) {
        if (alivePlayers.length === 1 && alivePlayers[0].id === neutral.id) {
          return { winner: 'neutral', winnerId: neutral.id, reason: '最後の生存者となりました', ghostWinners };
        }
      }
    }

    // ゴーストのみが勝利している場合（ゲームが終了していないが、ゴーストは達成済み）
    // この場合はゲーム続行なのでnullを返すが、ghostWinnersは記録されている
    return null;
  }

  getRandomWrongRole(correctRole, team) {
    const oppositeTeam = team === 'innocent' ? 'impostor' : (team === 'impostor' ? 'neutral' : 'innocent');
    const oppositeRoles = Object.entries(this.allRoles)
      .filter(([name, data]) => data.team === oppositeTeam && name !== correctRole)
      .map(([name]) => name);
    if (oppositeRoles.length === 0) return correctRole;
    return oppositeRoles[Math.floor(Math.random() * oppositeRoles.length)];
  }
}

module.exports = new RoleLogic();