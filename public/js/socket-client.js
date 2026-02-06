// socket-client.js - Socket.IO クライアント接続管理

class SocketClient {
  constructor() {
    this.socket = null;
    this.connected = false;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 5;
  }

  connect() {
    if (this.socket && this.connected) {
      console.log('既存のSocket接続を使用:', this.socket.id);
      return this.socket;
    }

    console.log('新しいSocket接続を作成');
    this.socket = io({
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: this.maxReconnectAttempts,
      forceNew: false, // 既存の接続を再利用
      transports: ['websocket', 'polling'] // WebSocketを優先
    });

    this.setupEventListeners();
    return this.socket;
  }

  setupEventListeners() {
    this.socket.on('connect', () => {
      console.log('Socket接続成功:', this.socket.id);
      this.connected = true;
      this.reconnectAttempts = 0;
    });

    this.socket.on('disconnect', (reason) => {
      console.log('Socket切断:', reason);
      this.connected = false;
      
      if (reason === 'io server disconnect') {
        // サーバー側から切断された場合は手動で再接続
        this.socket.connect();
      }
    });

    this.socket.on('connect_error', (error) => {
      console.error('接続エラー:', error);
      this.reconnectAttempts++;
      
      if (this.reconnectAttempts >= this.maxReconnectAttempts) {
        this.showConnectionError();
      }
    });

    this.socket.on('reconnect', (attemptNumber) => {
      console.log('再接続成功:', attemptNumber);
      this.reconnectAttempts = 0;
    });

    this.socket.on('reconnect_failed', () => {
      console.error('再接続失敗');
      this.showConnectionError();
    });
  }

  showConnectionError() {
    alert('サーバーに接続できません。ページを再読み込みしてください。');
  }

  // イベントリスナーの登録
  on(event, callback) {
    if (this.socket) {
      this.socket.on(event, callback);
    }
  }

  // イベントの送信
  emit(event, data, callback) {
    if (this.socket && this.connected) {
      if (callback) {
        this.socket.emit(event, data, callback);
      } else {
        this.socket.emit(event, data);
      }
    } else {
      console.error('Socket未接続');
    }
  }

  // イベントリスナーの削除
  off(event, callback) {
    if (this.socket) {
      this.socket.off(event, callback);
    }
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.connected = false;
    }
  }

  getSocketId() {
    return this.socket ? this.socket.id : null;
  }
}

// グローバルインスタンス
const socketClient = new SocketClient();