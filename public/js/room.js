// room.js - 待機室の処理

document.addEventListener('DOMContentLoaded', () => {
  const playerName = localStorage.getItem('playerName');
  const roomId = localStorage.getItem('roomId');
  const isHost = localStorage.getItem('isHost') === 'true';

  if (!playerName || !roomId) {
    window.location.href = '/';
    return;
  }

  console.log('待機室初期化:', { playerName, roomId, isHost });

  // Socket接続（既存の接続があれば再利用）
  const socket = socketClient.connect();

  // Socket接続イベントを明示的に監視
  if (socketClient.connected) {
    console.log('既にSocket接続済み');
    // 少し待ってからルーム情報を取得
    setTimeout(loadRoomInfo, 200);
  } else {
    console.log('Socket接続待機中...');
    socketClient.socket.once('connect', () => {
      console.log('Socket接続完了、ルーム情報取得');
      setTimeout(loadRoomInfo, 200);
    });
  }

  // DOM要素
  const roomIdDisplay = document.getElementById('roomIdDisplay');
  const copyRoomIdBtn = document.getElementById('copyRoomIdBtn');
  const playersList = document.getElementById('playersList');
  const playerCount = document.getElementById('playerCount');
  const maxPlayers = document.getElementById('maxPlayers');
  const configSection = document.getElementById('configSection');
  const startGameBtn = document.getElementById('startGameBtn');
  const leaveRoomBtn = document.getElementById('leaveRoomBtn');
  const chatMessages = document.getElementById('chatMessages');
  const chatInput = document.getElementById('chatInput');
  const sendChatBtn = document.getElementById('sendChatBtn');

  // 設定フィールド
  const maxPlayersInput = document.getElementById('maxPlayersInput');
  const discussionTimeInput = document.getElementById('discussionTimeInput');
  const nightTimeInput = document.getElementById('nightTimeInput');
  const votingTimeInput = document.getElementById('votingTimeInput');
  const rolesConfig = document.getElementById('rolesConfig');
  const saveConfigBtn = document.getElementById('saveConfigBtn');

  let currentRoom = null;

  // ルーム情報を取得する関数
  function loadRoomInfo() {
    console.log('ルーム情報取得リクエスト送信:', roomId);
    socketClient.emit('get-room-info', { roomId }, (response) => {
      console.log('ルーム情報取得レスポンス:', response);
      if (response.success) {
        console.log('ルーム:', response.room);
        console.log('プレイヤー数:', response.players?.length);
        console.log('プレイヤーリスト:', response.players);

        currentRoom = response.room;
        updatePlayersList(response.players);
        updateRoomInfo(response.room);
        addChatMessage('待機室に参加しました', 'system');
      } else {
        console.error('エラー:', response.error);
        alert('ルーム情報の取得に失敗しました: ' + response.error);
        window.location.href = '/home';
      }
    });
  }

  // 初期化
  roomIdDisplay.textContent = roomId;

  // ホストのみ設定を表示
  if (!isHost) {
    configSection.style.display = 'none';
    startGameBtn.style.display = 'none';
  }

  // ルームIDコピー
  copyRoomIdBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(roomId).then(() => {
      copyRoomIdBtn.textContent = 'コピー完了！';
      setTimeout(() => {
        copyRoomIdBtn.textContent = 'コピー';
      }, 2000);
    });
  });

  // チャット送信
  sendChatBtn.addEventListener('click', sendMessage);
  chatInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') sendMessage();
  });

  function sendMessage() {
    const message = chatInput.value.trim();
    if (!message) return;

    socketClient.emit('chat-message', {
      roomId,
      message,
      type: 'normal'
    });

    chatInput.value = '';
  }

  // 設定保存
  saveConfigBtn.addEventListener('click', () => {
    const config = {
      maxPlayers: parseInt(maxPlayersInput.value),
      discussionTime: parseInt(discussionTimeInput.value),
      nightTime: parseInt(nightTimeInput.value),
      votingTime: parseInt(votingTimeInput.value),
      roles: getRolesConfig()
    };

    console.log('設定を保存:', config);

    socketClient.emit('update-room-config', { roomId, config }, (response) => {
      console.log('設定保存レスポンス:', response);
      if (response.success) {
        alert('設定を保存しました');
      } else {
        alert('設定の保存に失敗しました: ' + response.error);
      }
    });
  });

  // 役職設定の取得
  function getRolesConfig() {
    const roles = {};
    const roleInputs = rolesConfig.querySelectorAll('input');
    roleInputs.forEach(input => {
      const roleName = input.dataset.role;
      const count = parseInt(input.value) || 0;
      if (count > 0 || roleName.includes('_random')) {
        // ランダム人数も0でない限り保存
        roles[roleName] = count;
      }
    });
    return roles;
  }

  // ゲーム開始
  startGameBtn.addEventListener('click', () => {
    if (!currentRoom) {
      alert('ルーム情報が読み込まれていません');
      return;
    }

    if (currentRoom.players.length < 4) {
      alert('最低4人のプレイヤーが必要です');
      return;
    }

    const configuredRoles = getRolesConfig();
    const totalRoles = Object.values(configuredRoles).reduce((sum, count) => sum + count, 0);

    if (totalRoles === 0) {
      alert('役職を設定してください。\n＋ボタンで役職を追加し、「設定を保存」ボタンを押してください。');
      return;
    }

    if (totalRoles !== currentRoom.players.length) {
      alert(`役職の総数(${totalRoles})がプレイヤー数(${currentRoom.players.length})と一致しません。\n現在のプレイヤー数に合わせて役職を設定してください。`);
      return;
    }

    if (confirm('ゲームを開始しますか？')) {
      socketClient.emit('start-game', { roomId }, (response) => {
        if (!response.success) {
          alert('ゲーム開始に失敗しました: ' + response.error);
        }
      });
    }
  });

  // 退室
  leaveRoomBtn.addEventListener('click', () => {
    if (confirm('本当に退室しますか？')) {
      localStorage.removeItem('roomId');
      localStorage.removeItem('isHost');
      window.location.href = '/home';
    }
  });

  // Socket イベント

  // ルーム更新
  socketClient.on('room-updated', (data) => {
    console.log('ルーム更新受信:', data);
    currentRoom = data.room;
    updatePlayersList(data.players);
    updateRoomInfo(data.room);
  });

  // 設定更新
  socketClient.on('room-config-updated', (data) => {
    console.log('設定更新受信:', data);
    if (!isHost) {
      updateConfigDisplay(data.config);
    }
  });

  // プレイヤー参加
  socketClient.on('player-joined', (data) => {
    console.log('プレイヤー参加:', data);
    addChatMessage(`${data.player.name}さんが参加しました`, 'system');
  });

  // プレイヤー退出
  socketClient.on('player-left', (data) => {
    console.log('プレイヤー退出:', data);
    addChatMessage(`${data.playerName}さんが退出しました`, 'system');
  });

  // チャットメッセージ受信
  socketClient.on('chat-message', (data) => {
    addChatMessage(data.message, 'normal', data.playerName);
  });

  // ゲーム開始
  socketClient.on('game-started', (data) => {
    console.log('ゲーム開始:', data);
    // Socket接続を維持したまま遷移
    setTimeout(() => {
      window.location.href = '/game';
    }, 500);
  });

  // プレイヤー一覧を更新
  function updatePlayersList(players) {
    console.log('プレイヤー一覧更新:', players);
    playersList.innerHTML = '';

    if (!players || players.length === 0) {
      playersList.innerHTML = '<p style="color: var(--text-secondary);">プレイヤーがいません</p>';
      return;
    }

    players.forEach(player => {
      const playerItem = document.createElement('div');
      playerItem.className = 'player-item';
      if (currentRoom && player.id === currentRoom.hostId) {
        playerItem.classList.add('host');
      }

      playerItem.innerHTML = `
        <span class="player-name">${player.name}</span>
        <span class="player-badge">${currentRoom && player.id === currentRoom.hostId ? 'ホスト' : 'プレイヤー'}</span>
      `;

      playersList.appendChild(playerItem);
    });
  }

  // ルーム情報を更新
  function updateRoomInfo(room) {
    console.log('ルーム情報更新:', room);
    playerCount.textContent = room.players.length;
    maxPlayers.textContent = room.config.maxPlayers;

    if (isHost) {
      maxPlayersInput.value = room.config.maxPlayers;
      discussionTimeInput.value = room.config.discussionTime;
      nightTimeInput.value = room.config.nightTime;
      votingTimeInput.value = room.config.votingTime;

      // 役職設定を表示（空でも表示）
      displayRolesConfig(room.config.roles || {});
    }
  }

  // 役職設定の表示
  function displayRolesConfig(roles) {
    // 定義: 各陣営に表示すべき役職リスト
    // both の役職は innocent と impostor 両方に配置する

    const commonRoles = ['ねずみ', 'ポリス', 'トラッパー', 'ルックアウト', 'インベスティゲーター', '挑発者', 'トラッカー'];

    // キー名のマッピング関数
    // 純粋な役職IDはそのまま、共通役職は `innocent_roleId` / `impostor_roleId` とする
    // ここでは表示名からIDへの簡易マッピング（roles.jsonのID定義と一致させる必要がある）
    // ※本来は roles.json をクライアントでも持っておくべきだが、ここでは簡易的にマッピングを定義

    const roleIdMap = {
      'バカ': 'baka',
      'ドクター': 'doctor',
      'ブレイマー': 'blamer',
      'クリーナー': 'cleaner',
      'ねずみ': 'nezumi',
      'ポリス': 'police',
      'トラッパー': 'trapper',
      'ルックアウト': 'lookout',
      'インベスティゲーター': 'investigator',
      '挑発者': 'provoker',
      'トラッカー': 'tracker',
      'シリアルキラー': 'serialkiller',
      'ボマー': 'bomber',
      'サバイバー': 'survivor',
      'シーフ': 'thief',
      '魔術師': 'magician',
      'ゴースト': 'ghost'
    };

    const rolesByTeam = {
      innocent: {
        title: 'イノセント',
        color: 'innocent',
        roles: [
          { name: 'バカ', key: 'baka' },
          { name: 'ドクター', key: 'doctor' },
          // 共通役職（イノセントとしてカウント）
          ...commonRoles.map(name => ({ name: `${name}(イノセント)`, key: `innocent_${roleIdMap[name]}` }))
        ]
      },
      impostor: {
        title: 'インポスター',
        color: 'impostor',
        roles: [
          { name: 'ブレイマー', key: 'blamer' },
          { name: 'クリーナー', key: 'cleaner' },
          // 共通役職（インポスターとしてカウント）
          ...commonRoles.map(name => ({ name: `${name}(インポスター)`, key: `impostor_${roleIdMap[name]}` }))
        ]
      },
      neutral: {
        title: 'ニュートラル',
        color: 'neutral',
        roles: [
          { name: 'シリアルキラー', key: 'serialkiller' },
          { name: 'ボマー', key: 'bomber' },
          { name: 'サバイバー', key: 'survivor' },
          { name: 'シーフ', key: 'thief' },
          { name: '魔術師', key: 'magician' },
          { name: 'ゴースト', key: 'ghost' }
        ]
      }
    };

    rolesConfig.innerHTML = '';

    // コンテナを作成して横並びにする
    const container = document.createElement('div');
    container.className = 'roles-config-container';
    container.style.display = 'flex';
    container.style.gap = '20px';
    container.style.overflowX = 'auto'; // 横スクロール対応

    // 各陣営ごとにセクションを作成
    Object.entries(rolesByTeam).forEach(([teamKey, teamData]) => {
      const teamSection = document.createElement('div');
      teamSection.className = 'role-team-column';
      teamSection.style.flex = '1';
      teamSection.style.minWidth = '250px';
      teamSection.style.backgroundColor = 'var(--surface-color)';
      teamSection.style.padding = '15px';
      teamSection.style.borderRadius = '8px';

      const teamTitle = document.createElement('h4');
      teamTitle.className = `role-team-title ${teamData.color}`;
      teamTitle.textContent = teamData.title;
      teamTitle.style.marginTop = '0';
      teamTitle.style.borderBottom = `2px solid var(--${teamData.color}-color)`;
      teamTitle.style.paddingBottom = '10px';
      teamSection.appendChild(teamTitle);

      // ランダム人数の設定（ニュートラル以外、あるいは必要ならニュートラルも）
      // 今回はイノセント・インポスターのみランダムがある前提（既存を踏襲）
      if (teamKey === 'innocent' || teamKey === 'impostor') {
        const randomSection = document.createElement('div');
        randomSection.className = 'random-role-section';
        randomSection.style.marginBottom = '15px';
        randomSection.style.padding = '10px';
        randomSection.style.backgroundColor = 'rgba(255, 255, 255, 0.05)';
        randomSection.style.borderRadius = '4px';

        const randomKey = `${teamKey}_random`;
        const randomCount = roles[randomKey] || 0;

        randomSection.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 5px;">
            <label>ランダム枠</label>
            <span style="font-size: 0.8em; opacity: 0.7;">(役職不問)</span>
          </div>
          <div class="role-count-controls" style="display: flex; gap: 5px; justify-content: center;">
            <button class="role-btn decrease" data-role="${randomKey}">−</button>
            <input 
              type="number" 
              min="0" 
              max="10" 
              value="${randomCount}"
              data-role="${randomKey}"
              class="role-count-input"
              readonly
              style="width: 40px; text-align: center;"
            >
            <button class="role-btn increase" data-role="${randomKey}">＋</button>
          </div>
        `;
        teamSection.appendChild(randomSection);
      }

      // 特定役職のリスト
      const rolesGrid = document.createElement('div');
      rolesGrid.className = 'roles-list';
      rolesGrid.style.display = 'flex';
      rolesGrid.style.flexDirection = 'column';
      rolesGrid.style.gap = '8px';

      teamData.roles.forEach(roleData => {
        const roleItem = document.createElement('div');
        roleItem.className = `role-config-item ${teamData.color}`;
        roleItem.style.display = 'flex';
        roleItem.style.justifyContent = 'space-between';
        roleItem.style.alignItems = 'center';
        roleItem.style.padding = '8px';
        roleItem.style.border = '1px solid rgba(255, 255, 255, 0.1)';
        roleItem.style.borderRadius = '4px';

        // 既存の設定値を取得（互換性のため、保存されたデータにプレフィックス付きキーがあればそれを使う）
        // 古いデータ形式（プレフィックスなし）の場合は、innocent/impostorのカラムに応じて振り分け...られないので0にする
        // ※データ移行はしないので、新規設定として扱う
        const currentCount = roles[roleData.key] || 0;

        roleItem.innerHTML = `
          <div class="role-name-display" style="font-size: 0.9em;">${roleData.name}</div>
          <div class="role-count-controls" style="display: flex; gap: 5px;">
            <button class="role-btn decrease" data-role="${roleData.key}">−</button>
            <input 
              type="number" 
              min="0" 
              max="10" 
              value="${currentCount}"
              data-role="${roleData.key}"
              class="role-count-input"
              readonly
              style="width: 40px; text-align: center;"
            >
            <button class="role-btn increase" data-role="${roleData.key}">＋</button>
          </div>
        `;

        rolesGrid.appendChild(roleItem);
      });

      teamSection.appendChild(rolesGrid);
      container.appendChild(teamSection);
    });

    rolesConfig.appendChild(container);

    // ボタンのイベントリスナーを追加（イベント委譲を使うと効率的だが既存コードに合わせて直接付与）
    document.querySelectorAll('.role-btn.increase').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const roleKey = e.target.dataset.role;
        const input = rolesConfig.querySelector(`input[data-role="${roleKey}"]`);
        const currentValue = parseInt(input.value) || 0;
        if (currentValue < 10) {
          input.value = currentValue + 1;
        }
      });
    });

    document.querySelectorAll('.role-btn.decrease').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const roleKey = e.target.dataset.role;
        const input = rolesConfig.querySelector(`input[data-role="${roleKey}"]`);
        const currentValue = parseInt(input.value) || 0;
        if (currentValue > 0) {
          input.value = currentValue - 1;
        }
      });
    });
  }

  // 設定表示の更新（非ホスト用）
  function updateConfigDisplay(config) {
    maxPlayers.textContent = config.maxPlayers;
  }

  // チャットメッセージ追加
  function addChatMessage(message, type = 'normal', sender = null) {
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

    chatMessages.appendChild(messageDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

});