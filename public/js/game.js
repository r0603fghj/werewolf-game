// game.js - ゲーム画面の処理（完全版）

document.addEventListener('DOMContentLoaded', () => {
  const playerName = localStorage.getItem('playerName');
  const roomId = localStorage.getItem('roomId');

  if (!playerName || !roomId) {
    window.location.href = '/';
    return;
  }

  console.log('ゲーム画面初期化:', { playerName, roomId });

  // Socket接続（既存の接続を再利用）
  const socket = socketClient.connect();

  console.log('Socket接続状態:', socketClient.connected);
  console.log('Socket ID:', socketClient.getSocketId());

  // Socket接続を確立してから初期化
  function initializeGame() {
    console.log('ゲーム状態を取得中...');

    socketClient.emit('get-game-state', { roomId, playerName }, (response) => {
      console.log('ゲーム状態取得レスポンス:', response);

      if (!response.success) {
        alert('ゲーム状態の取得に失敗しました: ' + response.error);
        window.location.href = '/room';
        return;
      }

      // ゲーム状態を設定
      currentPhase = response.game.phase;
      currentDay = response.game.dayCount;
      players = response.players;

      // ホストかどうかを設定
      isHost = response.isHost || false;
      console.log('ホストフラグ:', isHost);

      // 自分の役職を設定
      if (response.myRole) {
        myRoleData = response.myRole.role;
        myTeamData = response.myRole.team;
        isAlive = response.myRole.isAlive !== false; // 生存状態を設定

        // players配列から自分の生存状態も確認（二重チェック）
        const myPlayer = players.find(p => p.id === socketClient.getSocketId());
        if (myPlayer) {
          isAlive = myPlayer.isAlive !== false;
          console.log('自分の生存状態（players配列から）:', isAlive);
        }

        myRole.textContent = response.myRole.role;
        myTeam.textContent = getTeamName(response.myRole.team);
        myTeam.className = `role-team ${response.myRole.team}`;
        roleDescription.textContent = getRoleDescription(response.myRole.role);

        // 人狼の場合は人狼チャットを表示
        if (response.myRole.team === 'impostor') {
          werewolfChatTab.style.display = 'block';
        }

        // 死亡している場合は表示を更新
        if (!isAlive) {
          roleDescription.textContent += '（死亡）';
          console.log('自分は死亡しています。観戦モードになります。');
        }
      }

      // フェーズ表示を更新
      let phaseText = '昼フェーズ - 議論';
      if (response.game.phase === 'voting') {
        phaseText = '昼フェーズ - 投票';
      } else if (response.game.phase === 'night') {
        phaseText = '夜フェーズ';
      }
      phaseDisplay.textContent = phaseText;
      phaseDisplay.parentElement.className = `phase-info ${response.game.phase}`;
      dayCount.textContent = response.game.dayCount;

      // タイマー表示を初期化
      timerDisplay.textContent = '0/0 完了';
      timerDisplay.className = 'timer';

      // プレイヤー一覧を表示
      updatePlayersList();

      // アクションエリアを更新
      updateActionArea();

      addGameChatMessage('ゲームに参加しました', 'system');
      console.log('ゲーム画面の初期化完了');

      // 初期フェーズのタイマーを開始（phase-changedイベントを待たずに）
      // これはゲーム途中参加の場合に必要
      console.log('初期タイマーは phase-changed イベントで開始されます');
    });
  }

  if (socketClient.connected) {
    console.log('既にSocket接続済み、すぐに初期化');
    initializeGame();
  } else {
    console.log('Socket接続待機中...');
    socketClient.socket.once('connect', () => {
      console.log('Socket接続完了、ゲーム初期化');
      initializeGame();
    });
  }

  // DOM要素
  const phaseDisplay = document.getElementById('phaseDisplay');
  const dayCount = document.getElementById('dayCount');
  const timerDisplay = document.getElementById('timerDisplay');
  const myRole = document.getElementById('myRole');
  const myTeam = document.getElementById('myTeam');
  const roleDescription = document.getElementById('roleDescription');
  const gamePlayersList = document.getElementById('gamePlayersList');
  const actionArea = document.getElementById('actionArea');
  const gameChatMessages = document.getElementById('gameChatMessages');
  const gameChatInput = document.getElementById('gameChatInput');
  const sendGameChatBtn = document.getElementById('sendGameChatBtn');
  const gameLogMessages = document.getElementById('gameLogMessages');
  const gameResultModal = document.getElementById('gameResultModal');
  const resultTitle = document.getElementById('resultTitle');
  const resultContent = document.getElementById('resultContent');
  const backToRoomBtn = document.getElementById('backToRoomBtn');
  const werewolfChatTab = document.getElementById('werewolfChatTab');

  let currentPhase = 'voting';
  let currentDay = 1;
  let myRoleData = null;
  let myTeamData = null;
  let players = [];
  let selectedTarget = null;
  let activeChatType = 'normal';
  let timerInterval = null;
  let remainingTime = 0;
  let isHost = false; // ホストかどうか
  let isAlive = true; // 自分が生存しているかどうか

  // タイマー管理（タイマーなしモード対応）
  function startTimer(seconds) {
    console.log(`▶ startTimer呼び出し: ${seconds}秒`);
    stopTimer();

    // タイマーなしモード（seconds が 0 または undefined の場合）
    if (!seconds || seconds <= 0) {
      console.log('▶ タイマーなしモード：進行状況を表示');
      timerDisplay.textContent = '待機中...';
      timerDisplay.className = 'timer';
      return;
    }

    remainingTime = seconds;
    updateTimerDisplay();

    console.log(`▶ タイマー開始: ${seconds}秒からカウントダウン`);
    timerInterval = setInterval(() => {
      remainingTime--;
      updateTimerDisplay();

      if (remainingTime <= 0) {
        console.log('⏰ タイマー終了！');
        stopTimer();
      }
    }, 1000);
  }

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function updateTimerDisplay() {
    const minutes = Math.floor(remainingTime / 60);
    const seconds = remainingTime % 60;
    timerDisplay.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

    // 色の変更
    timerDisplay.className = 'timer';
    if (remainingTime <= 10) {
      timerDisplay.classList.add('danger');
    } else if (remainingTime <= 30) {
      timerDisplay.classList.add('warning');
    }
  }

  // 進行状況を表示
  function updateProgressDisplay(acted, total) {
    timerDisplay.textContent = `${acted}/${total} 完了`;
    timerDisplay.className = 'timer';
    if (acted === total) {
      timerDisplay.classList.add('complete');
    }
  }

  // チャットタブ切り替え
  document.querySelectorAll('.chat-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      // アクティブタブの更新
      document.querySelectorAll('.chat-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');

      const mode = tab.dataset.chat;

      // 表示切り替え
      const normalContainer = document.getElementById('normalChatContainer');
      const logContainer = document.getElementById('logContainer');

      if (mode === 'log') {
        if (normalContainer) normalContainer.style.display = 'none';
        if (logContainer) logContainer.style.display = 'flex';
      } else {
        if (normalContainer) normalContainer.style.display = 'flex';
        if (logContainer) logContainer.style.display = 'none';

        // チャットモード更新 (log以外)
        activeChatType = mode;
        console.log('チャットモード変更:', activeChatType);
      }
    });
  });

  // チャット送信
  sendGameChatBtn.addEventListener('click', sendGameChat);
  gameChatInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') sendGameChat();
  });

  function sendGameChat() {
    const message = gameChatInput.value.trim();
    if (!message) return;

    // 死亡している場合は霊界チャットになる等の処理が必要だが、
    // 現状は activeChatType (normal/werewolf) に基づいて送信

    // NOTE: 死亡時はサーバー側で制御するか、ここで判定するか
    // ここではシンプルに送信し、サーバーで検証させる

    socketClient.emit('game-chat-message', {
      roomId,
      message,
      type: activeChatType
    });

    // サーバーからのブロードキャストで表示されるので、ここでは表示しない

    gameChatInput.value = '';
  }

  // チャットタブ切り替え
  document.querySelectorAll('.chat-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.chat-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      activeChatType = tab.dataset.chat;
    });
  });

  // 結果画面から戻る
  backToRoomBtn.addEventListener('click', () => {
    window.location.href = '/room';
  });

  // Socket イベント

  // 役職割り当て
  socketClient.on('role-assigned', (data) => {
    console.log('役職割り当て:', data);
    myRoleData = data.role;
    myTeamData = data.team;

    myRole.textContent = data.role;
    myTeam.textContent = getTeamName(data.team);
    myTeam.className = `role-team ${data.team}`;

    // 人狼の場合は人狼チャットを表示
    if (data.team === 'impostor') {
      werewolfChatTab.style.display = 'block';
    }

    roleDescription.textContent = getRoleDescription(data.role);
  });

  // ゲーム開始
  socketClient.on('game-started', (data) => {
    console.log('ゲーム開始:', data);
    players = data.players;
    updatePlayersList();
  });

  // フェーズ変更
  socketClient.on('phase-changed', (data) => {
    console.log('★★★ phase-changed イベント受信 ★★★');
    console.log('データ:', data);

    currentPhase = data.phase;
    currentDay = data.dayCount || currentDay;

    phaseDisplay.textContent = data.phase === 'day' ? '昼フェーズ - 議論' : '夜フェーズ';
    phaseDisplay.parentElement.className = `phase-info ${data.phase}`;
    dayCount.textContent = currentDay;

    // タイマー開始
    if (data.timeLimit && data.timeLimit > 0) {
      console.log('★★★ タイマー開始:', data.timeLimit, '秒 ★★★');
      startTimer(data.timeLimit);
    } else {
      console.log('タイマー無効モード');
      timerDisplay.textContent = '--:--';
    }

    updateActionArea();
    addGameChatMessage(`${data.phase === 'day' ? '昼' : '夜'}フェーズが始まりました`, 'system');
  });

  // 投票開始
  socketClient.on('voting-started', (data) => {
    console.log('★★★ voting-started イベント受信 ★★★');
    console.log('データ:', data);

    currentPhase = 'voting';
    phaseDisplay.textContent = '昼フェーズ - 投票';
    phaseDisplay.parentElement.className = 'phase-info voting';

    // タイマー開始
    if (data.timeLimit && data.timeLimit > 0) {
      console.log('★★★ 投票タイマー開始:', data.timeLimit, '秒 ★★★');
      startTimer(data.timeLimit);
    } else {
      console.log('タイマー無効モード');
      timerDisplay.textContent = '--:--';
    }

    updateActionArea();
    addGameChatMessage('投票フェーズが始まりました', 'system');
  });

  // 投票結果
  socketClient.on('vote-result', (data) => {
    console.log('投票結果:', data);

    if (data.exiled) {
      const exiledPlayer = players.find(p => p.id === data.exiled);
      if (exiledPlayer) {
        exiledPlayer.isAlive = false;
        addGameChatMessage(`${exiledPlayer.name}が追放されました（${data.votes}票）`, 'system');

        // 自分が追放された場合
        if (data.exiled === socketClient.getSocketId()) {
          isAlive = false;
          addGameChatMessage('あなたは追放されました。観戦モードになります。', 'system');
        }
      }
    } else {
      addGameChatMessage('誰も追放されませんでした（過半数に達しませんでした）', 'system');
    }

    updatePlayersList();
    updateActionArea(); // 観戦モードに切り替え
    selectedTarget = null;
  });

  // 夜の結果
  socketClient.on('night-results', (data) => {
    console.log('夜の結果:', data);
    console.log('自分のSocket ID:', socketClient.getSocketId());

    // 復活したプレイヤーを処理
    if (data.revived && data.revived.length > 0) {
      data.revived.forEach(revivedId => {
        const revived = players.find(p => p.id === revivedId);
        if (revived) {
          revived.isAlive = true;
          // サバイバーなら盾、それ以外はドクター等の護衛と推測
          // ただし他プレイヤー視点では誰がどう助かったかわからない方がいいかも？
          // サバイバーの公開情報として「盾を使った」が出るわけではないが、生存したので結果オーライ
          // ここでは汎用的なメッセージにする
          addGameLogMessage(`${revived.name}は襲撃されましたが生存しました`, 'ability');

          // 自分が復活した場合
          if (revivedId === socketClient.getSocketId()) {
            isAlive = true;
            if (myRoleData === 'サバイバー') {
              addGameLogMessage('盾の効果により死亡を免れました', 'success');
            } else {
              addGameLogMessage('誰かの護衛により復活しました', 'ability');
            }
            updateActionArea();
          }
        }
      });
      updatePlayersList();
    }

    if (data.deaths && data.deaths.length > 0) {
      // 死亡通知を目立たせるためのメッセージ作成
      const victimNames = [];

      data.deaths.forEach(death => {
        console.log('死亡処理:', death);
        const victim = players.find(p => p.id === death.targetId);
        if (victim) {
          victim.isAlive = false;
          victimNames.push(victim.name);
          addGameChatMessage(`${victim.name}が死亡しました`, 'system');

          // 自分が死亡した場合（Socket IDで比較）
          const mySocketId = socketClient.getSocketId();
          console.log(`死亡判定: death.targetId=${death.targetId}, mySocketId=${mySocketId}`);
          if (death.targetId === mySocketId) {
            console.log('自分が死亡したことを検出');
            isAlive = false;
            addGameChatMessage('あなたは死亡しました。観戦モードになります。', 'system');
            // 即座にアクションエリアを更新
            updateActionArea();
          }
        }
      });

      updatePlayersList();

      // 全員に目立つ通知を表示（アラート）
      setTimeout(() => {
        alert(`【悲報】昨晩、以下のプレイヤーが死亡しました:\n\n${victimNames.join('\n')}`);
      }, 500);

      // 自分が死亡していない場合のみアクションエリアを更新
      if (isAlive) {
        updateActionArea();
      }
    } else if (!data.revived || data.revived.length === 0) {
      addGameChatMessage('誰も死亡しませんでした', 'system');
      setTimeout(() => {
        alert('【朗報】昨晩は平和でした。誰も死亡しませんでした。');
      }, 500);
    }
  });

  // チャットメッセージ
  socketClient.on('chat-message', (data) => {
    console.log('チャット受信:', data);
    addGameChatMessage(data.message, data.type || 'normal', data.playerName);
  });

  // 投票実行
  socketClient.on('vote-cast', (data) => {
    console.log('投票実行:', data);
  });

  // 行動確認
  socketClient.on('action-confirmed', (data) => {
    addGameLogMessage('能力を発動しました', 'ability');
  });

  // 投票進行状況
  socketClient.on('vote-progress', (data) => {
    console.log('投票進行状況:', data);
    updateProgressDisplay(data.voted, data.total);
  });

  // 夜行動進行状況
  socketClient.on('action-progress', (data) => {
    console.log('行動進行状況:', data);
    updateProgressDisplay(data.acted, data.total);
  });

  // フェーズ強制進行通知
  socketClient.on('phase-forced', (data) => {
    console.log('フェーズ強制進行:', data);
    addGameChatMessage(`ホストがフェーズを進めました: ${data.message}`, 'system');
  });

  // 調査結果通知
  socketClient.on('investigation-result', (data) => {
    console.log('調査結果受信:', data);

    let message = '';
    const target = players.find(p => p.id === data.targetId);
    const targetName = target ? target.name : '不明';

    switch (data.type) {
      case 'nezumi':
        message = `【ねずみ】${targetName} の役職は「${data.result.role}」(${getTeamName(data.result.team)})です`;
        // ねずみ結果はポップアップでも表示（自分が見た結果）
        alert(`【ねずみ能力結果】\nプレイヤー: ${targetName}\n役職: ${data.result.role}\n陣営: ${getTeamName(data.result.team)}`);
        break;
      case 'investigator':
        if (data.result.options) {
          const opt1 = data.result.options[0];
          const opt2 = data.result.options[1];
          message = `【インベスティゲーター】${targetName} の役職は「${opt1}」または「${opt2}」です`;
          alert(`【調査結果】\n${targetName} の役職候補:\n・${opt1}\n・${opt2}`);
        }
        break;
      case 'lookout':
        const visitorNames = data.result.visitors.map(vid => {
          const visitor = players.find(p => p.id === vid);
          return visitor ? visitor.name : '不明';
        }).join(', ');
        message = `【ルックアウト】${targetName} の家への訪問者: ${visitorNames || 'なし'}`;
        break;
      case 'tracker':
        const visitedPlayer = players.find(p => p.id === data.result.visitedHouse);
        const visitedName = visitedPlayer ? visitedPlayer.name : '不明';
        message = `【トラッカー】${targetName} は ${visitedName} の家を訪問しました`;
        break;
      default:
        message = `【調査結果】${JSON.stringify(data.result)}`;
    }

    addGameLogMessage(message, 'investigation');
  });

  // 訪問者通知（ドクター・ポリス・トラッパー）
  socketClient.on('visitor-notification', (data) => {
    console.log('訪問者通知受信:', data);

    let message = '';
    switch (data.type) {
      case 'doctor':
        message = `【ドクター】${data.visitorName}があなたの家を訪問しました`;
        addGameLogMessage(message, 'ability');
        break;
      case 'police':
        if (data.blocked) {
          message = `【ポリス】${data.visitorName}があなたの外出を阻止しました`;
          addGameLogMessage(message, 'ability');
        }
        break;
      case 'trapper':
        if (data.trapped) {
          message = `【トラッパー】あなたは${data.targetName}の家の前で罠にかかりました。行動ができませんでした`;
          addGameLogMessage(message, 'error');
        }
        break;
    }
  });

  // 訪問者通知（ドクター・ポリス・トラッパー）
  socketClient.on('visitor-notification', (data) => {
    // ... (省略)
  });

  // ねずみ公開演出
  socketClient.on('nezumi-reveal', (data) => {
    console.log('ねずみ公開:', data);
    const player = players.find(p => p.id === data.playerId);
    const name = player ? player.name : '誰か';

    addGameChatMessage(`【ねずみ】${name} が能力を行使しました`, 'system');
    addGameLogMessage(`${name} がねずみの能力を行使しました`, 'system'); // ログにも残す

    // モーション演出（画面中央にポップアップ）
    const overlay = document.createElement('div');
    overlay.style.position = 'fixed';
    overlay.style.top = '0';
    overlay.style.left = '0';
    overlay.style.width = '100%';
    overlay.style.height = '100%';
    overlay.style.backgroundColor = 'rgba(0,0,0,0.7)';
    overlay.style.display = 'flex';
    overlay.style.flexDirection = 'column';
    overlay.style.alignItems = 'center';
    overlay.style.justifyContent = 'center';
    overlay.style.zIndex = '9999';
    overlay.style.animation = 'fadeIn 0.5s';

    overlay.innerHTML = `
      <div style="font-size: 5rem; margin-bottom: 20px;">🐭</div>
      <h2 style="color: #a29bfe; font-size: 2.5rem; text-shadow: 0 0 20px #a29bfe; text-align: center;">
        ${name} が<br>ねずみの能力を行使！
      </h2>
    `;

    document.body.appendChild(overlay);

    // 3秒後に消す
    setTimeout(() => {
      overlay.style.animation = 'fadeOut 0.5s';
      setTimeout(() => document.body.removeChild(overlay), 450);
    }, 4000);
  });

  // 汎用ゲーム通知
  socketClient.on('game-notification', (data) => {
    // data: { type, message }
    // type: info, success, warning, error, system
    console.log('通知受信:', data);
    addGameLogMessage(data.message, data.type === 'error' ? 'error' : 'system');

    // 重要な通知はアラート表示
    if (data.type === 'error' || data.type === 'success' || data.type === 'warning') {
      alert(data.message);
    } else {
      addGameChatMessage(data.message, 'system');
    }
  });

  socketClient.on('game-end', (data) => {
    console.log('ゲーム終了:', data);
    stopTimer();
    showGameResult(data);
  });

  // プレイヤー一覧を更新
  function updatePlayersList() {
    console.log('プレイヤー一覧更新:', players.length);
    gamePlayersList.innerHTML = '';

    players.forEach(player => {
      const playerCard = document.createElement('div');
      playerCard.className = 'player-card';

      if (!player.isAlive) {
        playerCard.classList.add('dead');
      }
      if (player.id === socketClient.getSocketId()) {
        playerCard.classList.add('self');
      }
      if (selectedTarget === player.id) {
        playerCard.classList.add('selected');
      }

      const avatar = player.name.charAt(0).toUpperCase();
      const status = player.isAlive ? '生存' : '死亡';

      playerCard.innerHTML = `
        <div class="player-avatar">${avatar}</div>
        <div class="player-name">${player.name}</div>
        <div class="player-status">${status}</div>
      `;

      // クリックで選択
      playerCard.addEventListener('click', () => {
        if (player.isAlive && player.id !== socketClient.getSocketId()) {
          selectPlayer(player.id, playerCard);
        }
      });

      gamePlayersList.appendChild(playerCard);
    });
  }

  // プレイヤー選択
  function selectPlayer(playerId, cardElement) {
    document.querySelectorAll('.player-card.selected').forEach(card => {
      card.classList.remove('selected');
    });

    selectedTarget = playerId;
    cardElement.classList.add('selected');
    console.log('プレイヤー選択:', playerId);
  }

  // アクションエリアを更新
  function updateActionArea() {
    actionArea.innerHTML = '';

    // ホスト用の強制進行ボタン（共通）
    const hostControlHtml = isHost ? `
      <div class="host-controls" style="margin-top: 15px; padding-top: 15px; border-top: 1px solid var(--border-color);">
        <p style="font-size: 0.85rem; color: var(--text-secondary); margin-bottom: 8px;">ホスト専用：全員の行動を待たずにフェーズを進める</p>
        <button id="forceNextPhaseBtn" class="btn btn-warning" style="width: 100%;">フェーズを強制進行</button>
      </div>
    ` : '';

    // 死亡している場合は観戦モード
    if (!isAlive) {
      actionArea.innerHTML = `
        <h3>観戦モード</h3>
        <div class="ability-info spectator-info">
          <p>あなたは死亡しました。他のプレイヤーの行動を観戦できます。</p>
          <p>投票や能力の使用はできません。</p>
        </div>
        ${hostControlHtml}
      `;

      // ホスト用の強制進行ボタンのイベントリスナー（死亡後もホストは進行可能）
      const forceBtn = document.getElementById('forceNextPhaseBtn');
      if (forceBtn) {
        forceBtn.addEventListener('click', () => {
          if (confirm('本当にフェーズを強制進行しますか？\n（まだ行動していないプレイヤーはスキップ扱いになります）')) {
            forceNextPhase();
          }
        });
      }
      return;
    }

    if (currentPhase === 'voting') {
      // 投票フェーズ
      actionArea.innerHTML = `
        <h3>投票</h3>
        <div class="ability-info">
          <p>追放したいプレイヤーを選択してください</p>
        </div>
        <div class="action-buttons">
          <button id="voteBtn" class="btn btn-danger">投票</button>
          <button id="skipVoteBtn" class="btn btn-secondary">スキップ</button>
        </div>
        ${hostControlHtml}
      `;

      document.getElementById('voteBtn').addEventListener('click', () => {
        if (!selectedTarget) {
          alert('プレイヤーを選択してください');
          return;
        }
        vote(selectedTarget);
      });

      document.getElementById('skipVoteBtn').addEventListener('click', () => {
        vote('skip');
      });

    } else if (currentPhase === 'day') {
      // 昼フェーズ（議論） - 通常はここには来ないはず（すぐにvotingに移行するため）
      actionArea.innerHTML = `
        <h3>議論フェーズ</h3>
        <div class="ability-info">
          <p>他のプレイヤーと議論してください。投票フェーズが始まるまでお待ちください。</p>
        </div>
        ${hostControlHtml}
      `;

    } else if (currentPhase === 'night') {
      // 夜フェーズ：役職の能力
      const abilityInfo = getNightAbilityInfo(myRoleData);

      // ボタン生成ロジック変更
      let buttonsHtml = '';

      if (myRoleData === 'ボマー') {
        buttonsHtml = `
          <div class="action-buttons three-buttons">
            <button id="plantBtn" class="btn btn-primary">爆弾を設置</button>
            <button id="detonateBtn" class="btn btn-danger">すべて起爆</button>
            <button id="skipAbilityBtn" class="btn btn-secondary">スキップ</button>
          </div>
        `;
      } else if (myRoleData === 'サバイバー') {
        buttonsHtml = `
          <div class="action-buttons">
            <button id="survivorShieldBtn" class="btn btn-primary">盾を使う(自分を守る)</button>
            <button id="skipAbilityBtn" class="btn btn-secondary">温存する</button>
          </div>
        `;
      } else if (myRoleData === '魔術師') {
        // 魔術師用UI：役職予測ドロップダウン追加
        const rolesList = [
          'インポスター', 'バカ',
          '市民', 'ドクター', 'ポリス', 'トラッパー', 'ルックアウト',
          'インベスティゲーター', 'トラッカー', 'ゴースト', 'サバイバー',
          'シリアルキラー', 'ボマー', 'シーフ', '挑発者', 'ねずみ'
        ];
        const options = rolesList.map(r => `<option value="${r}">${r}</option>`).join('');

        buttonsHtml = `
           <div class="ability-controls" style="margin-bottom: 10px;">
             <label for="guessRoleSelect" style="display:block; margin-bottom:5px;">役職を予測:</label>
             <select id="guessRoleSelect" class="form-select" style="width:100%; padding:8px; border-radius:4px; border:1px solid #555; background:#333; color:white;">
               ${options}
             </select>
           </div>
           <div class="action-buttons">
             <button id="magicianKillBtn" class="btn btn-danger">雷を落とす</button>
             <button id="skipAbilityBtn" class="btn btn-secondary">スキップ</button>
           </div>
         `;
      } else if (myTeamData === 'impostor') {
        buttonsHtml = `
          <div class="action-buttons three-buttons">
            <button id="useAbilityBtn" class="btn btn-primary">能力を使う</button>
            <button id="killActionBtn" class="btn btn-danger">殺害する</button>
            <button id="skipAbilityBtn" class="btn btn-secondary">スキップ</button>
          </div>
        `;
      } else {
        // インポスター以外（通常）
        const isKillRole = ['シリアルキラー', '魔術師'].includes(myRoleData);
        const buttonClass = isKillRole ? 'btn-danger' : 'btn-primary';
        const buttonText = isKillRole ? '殺害する' : '能力を使う';

        buttonsHtml = `
          <div class="action-buttons">
            <button id="useAbilityBtn" class="btn ${buttonClass}">${buttonText}</button>
            <button id="skipAbilityBtn" class="btn btn-secondary">スキップ</button>
          </div>
        `;
      }

      actionArea.innerHTML = `
        <h3>夜の行動</h3>
        <div class="ability-info">
          <p>${abilityInfo}</p>
        </div>
        ${buttonsHtml}
        ${hostControlHtml}
      `;

      // イベントリスナー設定

      // 0. ボマー用ボタン
      const plantBtn = document.getElementById('plantBtn');
      const detonateBtn = document.getElementById('detonateBtn');

      if (plantBtn) {
        plantBtn.addEventListener('click', () => {
          if (!selectedTarget) {
            alert('爆弾を設置する対象を選択してください');
            return;
          }
          useAbility(selectedTarget, 'plant');
        });
      }

      if (detonateBtn) {
        detonateBtn.addEventListener('click', () => {
          if (confirm('これまで設置した爆弾をすべて起爆しますか？\n（この行動は阻止されません）')) {
            useAbility(null, 'detonate');
          }
        });
      }

      const magicianKillBtn = document.getElementById('magicianKillBtn');
      if (magicianKillBtn) {
        magicianKillBtn.addEventListener('click', () => {
          if (!selectedTarget) {
            alert('雷を落とす対象を選択してください');
            return;
          }
          const guessedRole = document.getElementById('guessRoleSelect').value;
          // useAbilityを拡張してguessedRoleを送れるようにする、あるいはsocketを直接呼ぶ
          // useAbilityは引数固定なので拡張する
          useAbility(selectedTarget, 'ability', { guessedRole });
        });
      }

      // 1. 能力ボタン
      const abilityBtn = document.getElementById('useAbilityBtn');
      if (abilityBtn) {
        abilityBtn.addEventListener('click', () => {
          const selfTargetRoles = ['サバイバー'];
          if (!selfTargetRoles.includes(myRoleData) && !selectedTarget) {
            alert('対象を選択してください');
            return;
          }
          const targetId = selfTargetRoles.includes(myRoleData) ? socketClient.getSocketId() : selectedTarget;
          useAbility(targetId, 'ability'); // type: 'ability'
        });
      }

      // 2. 殺害ボタン（インポスターのみ）
      const killBtn = document.getElementById('killActionBtn');
      if (killBtn) {
        killBtn.addEventListener('click', () => {
          if (!selectedTarget) {
            alert('殺害対象を選択してください');
            return;
          }
          useAbility(selectedTarget, 'kill'); // type: 'kill'
        });
      }

      // 3. スキップボタン
      const skipBtn = document.getElementById('skipAbilityBtn');
      if (skipBtn) {
        skipBtn.addEventListener('click', () => {
          useAbility(null);
        });
      }
    }

    // ホスト用の強制進行ボタンのイベントリスナー
    const forceBtn = document.getElementById('forceNextPhaseBtn');
    if (forceBtn) {
      forceBtn.addEventListener('click', () => {
        if (confirm('本当にフェーズを強制進行しますか？\n（まだ行動していないプレイヤーはスキップ扱いになります）')) {
          forceNextPhase();
        }
      });
    }
  }

  // フェーズ強制進行
  function forceNextPhase() {
    socketClient.emit('force-next-phase', { roomId }, (response) => {
      if (response.success) {
        addGameChatMessage('フェーズを強制進行しました', 'system');
      } else {
        alert('強制進行に失敗しました: ' + response.error);
      }
    });
  }

  // 投票
  function vote(targetId) {
    socketClient.emit('vote', { roomId, targetId }, (response) => {
      if (response && response.success) {
        const targetName = targetId === 'skip' ? 'スキップ' :
          players.find(p => p.id === targetId)?.name || '不明';
        addGameLogMessage(`投票: ${targetName}`, 'ability');
        selectedTarget = null;
        document.querySelectorAll('.player-card.selected').forEach(card => {
          card.classList.remove('selected');
        });

        // 投票後はボタンを無効化
        const voteBtn = document.getElementById('voteBtn');
        const skipBtn = document.getElementById('skipVoteBtn');
        if (voteBtn) voteBtn.disabled = true;
        if (skipBtn) skipBtn.disabled = true;
      } else {
        alert('投票に失敗しました: ' + (response ? response.error : '不明なエラー'));
      }
    });
  }

  // 能力使用
  function useAbility(targetId, type = 'ability', extraData = {}) {
    const action = {
      type: type,
      targetId: targetId,
      ...extraData
    };

    socketClient.emit('night-action', { roomId, action }, (response) => {
      if (response && response.success) {
        const targetName = targetId ?
          (targetId === socketClient.getSocketId() ? '自分' :
            players.find(p => p.id === targetId)?.name || '不明') : 'スキップ';

        // メッセージのカスタマイズ
        let actionMsg = `${myRoleData}の能力を発動`;
        if (type === 'kill') actionMsg = '殺害を実行';
        if (!targetId) actionMsg = '行動をスキップ';

        addGameLogMessage(`${actionMsg}: ${targetName}`, 'ability');
        selectedTarget = null;
        document.querySelectorAll('.player-card.selected').forEach(card => {
          card.classList.remove('selected');
        });

        // 行動後はボタンを無効化
        const abilityBtn = document.getElementById('useAbilityBtn');
        const killBtn = document.getElementById('killActionBtn');
        const skipBtn = document.getElementById('skipAbilityBtn');
        const magBtn = document.getElementById('magicianKillBtn');
        const plantBtn = document.getElementById('plantBtn');
        const detBtn = document.getElementById('detonateBtn');
        const surBtn = document.getElementById('survivorShieldBtn');

        if (abilityBtn) abilityBtn.disabled = true;
        if (killBtn) killBtn.disabled = true;
        if (skipBtn) skipBtn.disabled = true;
        if (magBtn) magBtn.disabled = true;
        if (plantBtn) plantBtn.disabled = true;
        if (detBtn) detBtn.disabled = true;
        if (surBtn) surBtn.disabled = true;
      } else {
        alert('行動に失敗しました: ' + (response ? response.error : '不明なエラー'));
      }
    });
  }

  // ゲーム結果を表示
  function showGameResult(data) {
    const winnerName = data.winner === 'innocent' ? 'イノセント陣営' :
      data.winner === 'impostor' ? 'インポスター陣営' :
        'ニュートラル';

    resultTitle.textContent = `${winnerName}の勝利！`;
    resultTitle.className = data.winner;

    // ゴーストの勝利者がいる場合の追加メッセージ
    let ghostWinMessage = '';
    if (data.ghostWinners && data.ghostWinners.length > 0) {
      const ghostNames = data.ghostWinners.map(ghostId => {
        const ghost = players.find(p => p.id === ghostId);
        return ghost ? ghost.name : '不明';
      }).join(', ');
      ghostWinMessage = `<div class="winner-announcement neutral" style="margin-top: 10px; background: rgba(155, 89, 182, 0.2); border-color: #9b59b6;">
        🕯️ ゴーストの勝利: ${ghostNames} (復讐成功)
      </div>`;
    }

    resultContent.innerHTML = `
      <div class="winner-announcement ${data.winner}">
        ${data.reason}
      </div>
      ${ghostWinMessage}
      <div class="result-players">
        <h4>最終結果</h4>
        <div class="result-player-list">
          ${players.map(p => {
      const isGhostWinner = data.ghostWinners && data.ghostWinners.includes(p.id);
      const isTeamWinner = p.team === data.winner;
      const winnerClass = isGhostWinner || isTeamWinner ? 'winner' : '';
      return `
            <div class="result-player-item ${winnerClass}">
              <div>${p.name}${isGhostWinner ? ' 👻' : ''}</div>
              <div style="font-size: 0.85rem; color: var(--text-secondary);">${p.role || '???'}</div>
              <div style="font-size: 0.85rem;">${p.isAlive ? '生存' : '死亡'}</div>
            </div>
          `}).join('')}
        </div>
      </div>
    `;

    gameResultModal.classList.add('active');
  }

  // チャットメッセージ追加
  function addGameChatMessage(message, type = 'normal', sender = null) {
    const messageDiv = document.createElement('div');
    messageDiv.className = `chat-message ${type}`;

    if (type === 'system') {
      messageDiv.innerHTML = `<span style="color: var(--warning-color);">${message}</span>`;
    } else {
      const time = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
      messageDiv.innerHTML = `
        <span class="sender">${sender}:</span>
        <span>${message}</span>
        <span class="timestamp">${time}</span>
      `;
    }

    gameChatMessages.appendChild(messageDiv);
    gameChatMessages.scrollTop = gameChatMessages.scrollHeight;
  }

  // ログメッセージ追加
  function addGameLogMessage(message, logType = 'system') {
    const logDiv = document.createElement('div');
    logDiv.className = `log-message ${logType}`;

    const time = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
    logDiv.innerHTML = `
      <span style="color: var(--text-secondary); font-size: 0.85rem;">[${time}]</span>
      <span>${message}</span>
    `;

    gameLogMessages.appendChild(logDiv);
    gameLogMessages.scrollTop = gameLogMessages.scrollHeight;
  }

  // ユーティリティ関数

  function getTeamName(team) {
    switch (team) {
      case 'innocent': return 'イノセント';
      case 'impostor': return 'インポスター';
      case 'neutral': return 'ニュートラル';
      default: return '不明';
    }
  }

  function getRoleDescription(role) {
    const descriptions = {
      'バカ': '何の能力も持っていませんが、本人は気づいていません',
      'ドクター': '選択したプレイヤーを死亡から守ることができます',
      'ブレイマー': '他のプレイヤーを殺害できます',
      'クリーナー': '死亡者の役職を隠すことができます',
      'ねずみ': '選択したプレイヤーの役職を調査できます（1回のみ、翌朝公開）',
      'ポリス': '選択したプレイヤーの外出を防止します',
      'トラッパー': '選択したプレイヤーの家に罠を仕掛けます',
      'ルックアウト': '誰がどこを訪問したかを調査できます',
      'インベスティゲーター': '役職を2択に絞り込むことができます',
      '挑発者': '翌日2票入った状態にできます',
      'トラッカー': '誰がどこを訪問したかを追跡します',
      'シリアルキラー': '妨害されずにキルできます',
      'ボマー': '爆弾を設置・起爆できます',
      'サバイバー': '3回まで復活できます',
      'シーフ': 'キルして役職を盗みます',
      '魔術師': '役職を当てればキル、外れると自分が死ぬ',
      'ゴースト': '追放されたら道連れにできます'
    };
    return descriptions[role] || '特殊な能力を持っています';
  }

  function getNightAbilityInfo(role) {
    const abilities = {
      'ドクター': '守りたいプレイヤーを選択してください',
      'ブレイマー': '殺害したいプレイヤーを選択してください',
      'クリーナー': '役職を隠したいプレイヤーを選択してください',
      'ねずみ': '役職を調査したいプレイヤーを選択してください',
      'ポリス': '外出を阻止したいプレイヤーを選択してください',
      'トラッパー': '罠を仕掛けたいプレイヤーを選択してください',
      'ルックアウト': '監視したいプレイヤーを選択してください',
      'インベスティゲーター': '調査したいプレイヤーを選択してください',
      '挑発者': '挑発したいプレイヤーを選択してください',
      'トラッカー': '追跡したいプレイヤーを選択してください',
      'シリアルキラー': 'キルしたいプレイヤーを選択してください',
      'ボマー': '爆弾を設置するか起爆してください',
      'サバイバー': '自分を守ります（自動）',
      'シーフ': 'キルして役職を盗みたいプレイヤーを選択してください',
      '魔術師': '役職を予測してキルしたいプレイヤーを選択してください',
      'ゴースト': 'ろうそくを置きたいプレイヤーを選択してください'
    };
    return abilities[role] || '能力を使用する対象を選択してください';
  }
});