// ==============================
// main.js（完全版）
// クライアント側：ゲーム進行イベント受信
// ==============================

import { 
    renderNightActionUI,
    renderVoteUI,
    showNightResult,
    showVoteResult,
    showSystemMessage
} from "./ui.js";

// socket.io 取得（グローバルに配置済み想定）
const socket = window.socket;


// ------------------------------------
// 1. ゲーム開始
// ------------------------------------
socket.on("gameStart", (data) => {
    showSystemMessage("ゲーム開始！");
    console.log("Game Started:", data);
});


// ------------------------------------
// 2. 夜フェーズ開始（役職のアクション UI を出す）
// ------------------------------------
socket.on("nightPhase", (data) => {
    const { players, myId, role } = data;
    renderNightActionUI(players, myId, role);
});


// ------------------------------------
// 3. 夜結果（人狼の襲撃/占い結果など）
// ------------------------------------
socket.on("nightResult", (data) => {
    showNightResult(data);
});


// ------------------------------------
// 4. 昼フェーズ開始（投票 UI）
// ------------------------------------
socket.on("votePhase", (data) => {
    const { players, myId } = data;
    renderVoteUI(players, myId);
});


// ------------------------------------
// 5. 投票結果（追放者）
// ------------------------------------
socket.on("voteResult", (data) => {
    showVoteResult(data);
});


// ------------------------------------
// 6. ゲーム終了（勝敗表示）
// ------------------------------------
socket.on("gameOver", (data) => {
    const { winner } = data;
    showSystemMessage(`ゲーム終了！ 勝者：${winner}`);
});


// ------------------------------------
// 7. 汎用的なメッセージ
// ------------------------------------
socket.on("systemMessage", (msg) => {
    showSystemMessage(msg);
});


// ---------------
// デバッグ表示
// ---------------
console.log("main.js loaded");
