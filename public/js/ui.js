// public/js/ui.js
// ------------------------------------------------------------
// ui.js   → 夜アクションUI、人狼チャットUI、昼/投票/結果の制御
// ------------------------------------------------------------

// 送信用関数をインポート（socket-client.js 側で export されている想定）
import {
  sendWolfTarget,
  sendSeerTarget,
  sendKnightTarget,
  finishNightActions
} from "./socket-client.js";

// 安全に使える socket 参照（window に設定されていればそれを使う）
const socket = (typeof window !== "undefined" && window.socket) ? window.socket : { id: null };

// utility: 安全に DOM を取る
function $id(id) {
  return document.getElementById(id);
}

// ----------------------------------------
// 夜 UI / 夜アクション
// ----------------------------------------

/**
 * showNightUI(info, myRole)
 * info: { players: [{id,name,alive?,isDead?}], ... }
 * myRole: string (e.g. "werewolf","seer","knight","villager","medium")
 */
export function showNightUI(info = {}, myRole = null) {
  // support window calls
  window.showNightUI && (window.showNightUI = window.showNightUI);

  const nightUI = $id("night-ui");
  const roleText = $id("night-role-text");
  const targetList = $id("night-target-list");
  const finishBtn = $id("night-finish-btn");

  if (!nightUI || !targetList || !finishBtn) {
    // Fallback: try the other night-action elements (legacy)
    const legacyActionBox = $id("night-action-select");
    const legacySendBtn = $id("night-action-send");

    // if legacy exists, delegate to showNightLegacy
    if (legacyActionBox && legacySendBtn) {
      showNightLegacyUI(info, myRole);
      return;
    }

    console.warn("showNightUI: required DOM elements not found");
    return;
  }

  // initialize
  nightUI.style.display = "block";
  targetList.innerHTML = "";
  finishBtn.style.display = "none";
  finishBtn.disabled = false;
  roleText.textContent = `あなたの役職：${(myRole || window.myRole || "不明")}`;

  const alivePlayers = Array.isArray(info.players) ? info.players.slice() : [];

  // create target buttons (exclude self)
  alivePlayers.forEach(p => {
    if (!p || p.id === (socket && socket.id)) return;

    const btn = document.createElement("button");
    btn.textContent = `${p.name} を選択`;
    btn.style.display = "block";
    btn.style.margin = "6px 0";

    btn.onclick = () => {
      // send appropriate night action based on role
      if (!myRole && window.myRole) myRole = window.myRole;
      if (!myRole) {
        // if still unknown, try to infer by role badge in players list
        myRole = (window.myRole || null);
      }

      if (myRole === "werewolf" || myRole === "人狼") {
        // human-friendly: accept both english and jp role names
        sendWolfTarget(p.id);
      } else if (myRole === "seer" || myRole === "占い師") {
        sendSeerTarget(p.id);
      } else if (myRole === "knight" || myRole === "騎士" || myRole === "hunter") {
        sendKnightTarget(p.id);
      } else {
        // village/no-action roles typically don't send
        // but if there is a generic night action API, it could be used
        console.log("この役職は夜行動を送信しません:", myRole);
      }

      // reveal finish button
      finishBtn.style.display = "inline-block";
      finishBtn.disabled = false;

      // small feedback
      addTempLog(`🎯 夜行動を選択: ${p.name}`);
    };

    targetList.appendChild(btn);
  });

  // finish button handler
  finishBtn.onclick = () => {
    finishBtn.disabled = true;
    finishBtn.textContent = "行動完了（送信済み）";
    finishNightActions();
    // optionally hide UI until next night
    setTimeout(() => {
      nightUI.style.display = "none";
    }, 600);
  };
}

/**
 * Legacy night UI (for backward compatibility)
 * Uses elements: #night-action-select, #night-action-send
 */
function showNightLegacyUI(info = {}, myRole = null) {
  const actionBox = $id("night-action-select");
  const sendBtn = $id("night-action-send");
  if (!actionBox || !sendBtn) return;

  actionBox.innerHTML = "";
  const players = Array.isArray(info.players) ? info.players.slice() : (window.playerList || []);
  const alivePlayers = players.filter(p => p.alive !== false);

  let html = "";

  const role = myRole || window.myRole || null;

  if (role === "werewolf" || role === "人狼") {
    html += "<label>襲撃対象：</label>";
    html += `<select id="night-target">`;
    alivePlayers.forEach(p => {
      if (p.id !== (socket && socket.id)) {
        html += `<option value="${p.id}">${escapeHtml(p.name || p.id)}</option>`;
      }
    });
    html += `</select>`;
  } else if (role === "seer" || role === "占い師") {
    html += "<label>占う相手：</label>";
    html += `<select id="night-target">`;
    alivePlayers.forEach(p => {
      html += `<option value="${p.id}">${escapeHtml(p.name || p.id)}</option>`;
    });
    html += `</select>`;
  } else if (role === "hunter" || role === "騎士") {
    html += "<label>護衛対象：</label>";
    html += `<select id="night-target">`;
    alivePlayers.forEach(p => {
      html += `<option value="${p.id}">${escapeHtml(p.name || p.id)}</option>`;
    });
    html += `</select>`;
  } else if (role === "medium" || role === "霊媒師") {
    html += "霊媒師は夜に行動を行いません。";
  } else {
    html += "この役職は夜に行動がありません。";
  }

  actionBox.innerHTML = html;

  sendBtn.onclick = () => {
    const target = $id("night-target") ? $id("night-target").value : null;
    const roomId = localStorage.getItem("roomId");
    const action = {
      role: role,
      targetId: target
    };
    // fallback: if window.sendNightActions exists use it
    if (typeof window.sendNightActions === "function") {
      window.sendNightActions(roomId, action);
    } else {
      // try role specific functions
      if (role === "werewolf" || role === "人狼") sendWolfTarget(target);
      else if (role === "seer" || role === "占い師") sendSeerTarget(target);
      else if (role === "hunter" || role === "騎士") sendKnightTarget(target);
    }
    actionBox.innerHTML = "";
    if ($id("night-ui")) $id("night-ui").style.display = "none";
  };
}

// ----------------------------------------
// 夜の結果 UI (統合版)
// ----------------------------------------
export function showNightResultUI(result = {}) {
  const box = $id("night-result-ui");
  const text = $id("night-result-text");

  if (!box || !text) {
    // fallback to log
    addLog(`[夜の結果] ${JSON.stringify(result)}`);
    return;
  }

  let msg = "";

  if (result.killed) {
    msg += `死亡者：${escapeHtml(result.killed)}<br>`;
  } else {
    msg += `死亡者：なし（護衛成功の可能性）<br>`;
  }

  if (result.seer) {
    const targetName = result.seer.targetName || result.seer.targetId || "";
    msg += `占い結果：${escapeHtml(targetName)} は ${escapeHtml(result.seer.role || result.seer.result || "")}<br>`;
  }

  if (result.medium) {
    msg += `霊媒結果：前日の犠牲者は ${escapeHtml(result.medium.deadId || "")} が ${escapeHtml(result.medium.role || "")} でした。<br>`;
  }

  if (result.protected) {
    msg += `護衛された：${escapeHtml(result.protected)}<br>`;
  }

  text.innerHTML = msg;
  box.style.display = "block";
  addLog(`[夜の結果] ${msg}`);
}

// ----------------------------------------
// 人狼チャット UI
// ----------------------------------------
export function showWolfChatUIIfWerewolf(role) {
  const box = $id("wolf-chat-ui") || $id("wolf-chat-container");
  if (!box) return;
  if (role === "werewolf" || role === "人狼") {
    box.style.display = "block";
  }
  // also expose to window for legacy
  window.showWolfChatUIIfWerewolf = showWolfChatUIIfWerewolf;
}

export function addWolfChatMessage({ from, message }) {
  const log = $id("wolf-chat-log") || $id("wolf-chat-log");
  if (!log) return;
  const row = document.createElement("div");
  row.innerHTML = `<b>${escapeHtml(from)}</b>: ${escapeHtml(message)}`;
  log.appendChild(row);
  log.scrollTop = log.scrollHeight;
}

// ----------------------------------------
// 朝フェーズ UI（Day）
// ----------------------------------------
export function showDayUI(info = {}) {
  // info = { alivePlayers: [...] } or { players: [...] }
  const alivePlayers = Array.isArray(info.alivePlayers) ? info.alivePlayers :
                       Array.isArray(info.players) ? info.players : [];

  // log box
  const logBox = $id("log-messages") || $id("game-log");
  if (logBox) {
    const msg = document.createElement("div");
    msg.textContent = `🌅 朝になりました。生存者：${alivePlayers.map(p => p.name).join(", ")}`;
    logBox.appendChild(msg);
    logBox.scrollTop = logBox.scrollHeight;
  }

  // update alive list UI
  updateAlivePlayerListUI(alivePlayers);

  // show vote UI (legacy placement: vote-area or vote-ui)
  if (typeof showVoteUI === "function") {
    showVoteUI({ alivePlayers });
  } else if (typeof window.showVoteUI === "function") {
    window.showVoteUI({ alivePlayers });
  }
}

// helper to update a small alive-list element
export function updateAlivePlayerListUI(players = []) {
  const box = $id("alive-list");
  if (!box) return;
  box.innerHTML = "";
  players.forEach(p => {
    const div = document.createElement("div");
    div.textContent = p.name;
    box.appendChild(div);
  });
}

// ----------------------------------------
// 昼（投票）UI - 新仕様: voteArea と vote-ui 互換
// ----------------------------------------
export function showVoteUI(data = {}) {
  // data may be { alivePlayers: [...] } or full players array
  const players = Array.isArray(data.alivePlayers) ? data.alivePlayers :
                  Array.isArray(data) ? data : (data.players || []);

  const voteArea = $id("voteArea") || $id("vote-area") || $id("vote-ui") || $id("vote-area");
  if (!voteArea) return;

  voteArea.innerHTML = "<h3>昼フェーズ：投票する相手を選んでください</h3>";

  players.forEach(p => {
    if (!p || p.id === (socket && socket.id) || p.isDead === true || p.alive === false) return;

    const btn = document.createElement("button");
    btn.textContent = `${p.name} に投票`;
    btn.style.display = "block";
    btn.style.margin = "6px 0";

    btn.onclick = () => {
      // prefer window.sendVoteToServer if present (legacy)
      if (typeof window.sendVoteToServer === "function") {
        window.sendVoteToServer(p.id);
      } else {
        // try emitting directly if socket exists on window
        if (socket && socket.emit) {
          socket.emit("vote", { roomId: localStorage.getItem("roomId"), targetId: p.id });
        } else {
          console.warn("投票送信手段が見つかりません");
        }
      }

      voteArea.innerHTML = `<p>あなたは ${escapeHtml(p.name)} に投票しました</p>`;
    };

    voteArea.appendChild(btn);
  });
}

// ----------------------------------------
// 投票結果 UI (統合)
// ----------------------------------------
export function showVoteResultUI(result = {}) {
  const log = $id("log-messages") || $id("game-log");
  if (!log) return;

  const wrap = document.createElement("div");
  wrap.className = "vote-result";

  if (result.executed || result.executedId || result.executedPlayer) {
    const who = result.executed || result.executedId || result.executedPlayer;
    wrap.innerHTML = `<h3>🪓 処刑されたプレイヤー: ${escapeHtml(who)}</h3>`;
  } else {
    wrap.innerHTML = `<h3>😐 同票のため誰も処刑されませんでした</h3>`;
  }

  // votes map may be in different shapes
  const votes = result.votes || result.count || {};

  wrap.innerHTML += "<div><strong>投票一覧:</strong></div>";
  Object.entries(votes).forEach(([voter, target]) => {
    const p = document.createElement("div");
    p.textContent = `${escapeHtml(voter)} → ${escapeHtml(target)}`;
    wrap.appendChild(p);
  });

  log.appendChild(wrap);
  log.scrollTop = log.scrollHeight;
}

// ----------------------------------------
// 汎用ロギング UI
// ----------------------------------------
export function showSystemMessage(text = "") {
  addLog(text, "gray");
}

// temporary helper to show a small log
function addTempLog(msg) {
  addLog(msg, "gray");
}

// generic addLog - uses #log-messages
export function addLog(msg = "", color) {
  const logEl = $id("log-messages") || $id("game-log");
  if (!logEl) return;
  const d = document.createElement("div");
  d.innerHTML = msg;
  if (color) d.style.color = color;
  logEl.appendChild(d);
  logEl.scrollTop = logEl.scrollHeight;
}

// ----------------------------------------
// レガシー/互換エクスポート（window 経由で古いコードからも呼ばれることを想定）
// ----------------------------------------
window.showNightUI = showNightUI;
window.showNightResultUI = showNightResultUI;
window.showDayUI = showDayUI;
window.showVoteUI = showVoteUI;
window.showVoteResultUI = showVoteResultUI;
window.showWolfChatUIIfWerewolf = showWolfChatUIIfWerewolf;
window.addWolfChatMessage = addWolfChatMessage;
window.updateAlivePlayerListUI = updateAlivePlayerListUI;
window.renderVoteUI = showVoteUI;

// ----------------------------------------
// ヘルパー関数
// ----------------------------------------
function escapeHtml(s) {
  if (s === null || s === undefined) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
