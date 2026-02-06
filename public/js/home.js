// home.js - ホーム画面の処理

document.addEventListener('DOMContentLoaded', () => {
  // プレイヤー名の確認
  const playerName = localStorage.getItem('playerName');
  if (!playerName) {
    window.location.href = '/';
    return;
  }

  document.getElementById('playerNameDisplay').textContent = playerName;

  // Socket接続
  socketClient.connect();

  // DOM要素の取得
  const createRoomBtn = document.getElementById('createRoomBtn');
  const joinRoomBtn = document.getElementById('joinRoomBtn');
  const roomListBtn = document.getElementById('roomListBtn');
  const joinModal = document.getElementById('joinModal');
  const roomListModal = document.getElementById('roomListModal');
  const roomIdInput = document.getElementById('roomIdInput');
  const confirmJoinBtn = document.getElementById('confirmJoinBtn');
  const cancelJoinBtn = document.getElementById('cancelJoinBtn');
  const closeRoomListBtn = document.getElementById('closeRoomListBtn');
  const roomListContainer = document.getElementById('roomListContainer');

  // ルーム作成
  createRoomBtn.addEventListener('click', () => {
    socketClient.emit('create-room', { playerName }, (response) => {
      if (response.success) {
        console.log('ルーム作成成功:', response.room);
        localStorage.setItem('roomId', response.room.id);
        localStorage.setItem('isHost', 'true');
        
        // Socket接続が確立するまで少し待つ
        setTimeout(() => {
          window.location.href = '/room';
        }, 100);
      } else {
        alert('ルーム作成に失敗しました: ' + response.error);
      }
    });
  });

  // ルーム参加モーダルを開く
  joinRoomBtn.addEventListener('click', () => {
    joinModal.classList.add('active');
    roomIdInput.focus();
  });

  // ルーム参加
  confirmJoinBtn.addEventListener('click', () => {
    const roomId = roomIdInput.value.trim().toUpperCase();
    if (!roomId) {
      alert('ルームIDを入力してください');
      return;
    }

    socketClient.emit('join-room', { roomId, playerName }, (response) => {
      if (response.success) {
        console.log('ルーム参加成功:', response.room);
        localStorage.setItem('roomId', roomId);
        localStorage.setItem('isHost', 'false');
        
        // Socket接続が確立するまで少し待つ
        setTimeout(() => {
          window.location.href = '/room';
        }, 100);
      } else {
        alert('ルーム参加に失敗しました: ' + response.error);
      }
    });
  });

  // モーダルを閉じる
  cancelJoinBtn.addEventListener('click', () => {
    joinModal.classList.remove('active');
    roomIdInput.value = '';
  });

  // Enterキーでルーム参加
  roomIdInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      confirmJoinBtn.click();
    }
  });

  // ルーム一覧を表示
  roomListBtn.addEventListener('click', () => {
    socketClient.emit('get-room-list', (response) => {
      if (response.success) {
        displayRoomList(response.rooms);
        roomListModal.classList.add('active');
      } else {
        alert('ルーム一覧の取得に失敗しました');
      }
    });
  });

  // ルーム一覧モーダルを閉じる
  closeRoomListBtn.addEventListener('click', () => {
    roomListModal.classList.remove('active');
  });

  // ルーム一覧の表示
  function displayRoomList(rooms) {
    roomListContainer.innerHTML = '';

    if (rooms.length === 0) {
      roomListContainer.innerHTML = '<p style="text-align: center; color: var(--text-secondary);">現在参加可能なルームはありません</p>';
      return;
    }

    rooms.forEach(room => {
      const roomItem = document.createElement('div');
      roomItem.className = 'room-list-item';
      
      const statusClass = room.status === 'waiting' ? 'waiting' : 'playing';
      const statusText = room.status === 'waiting' ? '待機中' : 'プレイ中';
      
      roomItem.innerHTML = `
        <div class="room-info-text">
          <div class="room-name">ルーム: ${room.id}</div>
          <div class="room-players">ホスト: ${room.hostName} | プレイヤー: ${room.playerCount}/${room.maxPlayers}</div>
        </div>
        <div class="room-status ${statusClass}">${statusText}</div>
      `;

      if (room.status === 'waiting' && room.playerCount < room.maxPlayers) {
        roomItem.addEventListener('click', () => {
          socketClient.emit('join-room', { roomId: room.id, playerName }, (response) => {
            if (response.success) {
              localStorage.setItem('roomId', room.id);
              localStorage.setItem('isHost', 'false');
              window.location.href = '/room';
            } else {
              alert('ルーム参加に失敗しました: ' + response.error);
            }
          });
        });
      } else {
        roomItem.style.cursor = 'not-allowed';
        roomItem.style.opacity = '0.6';
      }

      roomListContainer.appendChild(roomItem);
    });
  }

  // モーダルの外側をクリックで閉じる
  window.addEventListener('click', (e) => {
    if (e.target === joinModal) {
      joinModal.classList.remove('active');
    }
    if (e.target === roomListModal) {
      roomListModal.classList.remove('active');
    }
  });
});