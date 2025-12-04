// popup.js

document.addEventListener("DOMContentLoaded", () => {
  renderTasks();

  document.getElementById("add-btn").addEventListener("click", handleAddTask);
  document.getElementById("submit-rating-btn").addEventListener("click", submitRating);
  document.getElementById("cancel-rating-btn").addEventListener("click", closeRatingModal);
  
  // Rating buttons logic
  document.querySelectorAll(".rating-btn").forEach(btn => {
    btn.addEventListener("click", (e) => {
      document.querySelectorAll(".rating-btn").forEach(b => b.classList.remove("selected"));
      e.target.classList.add("selected");
    });
  });
});

let currentCompletingTaskId = null;

/**
 * タスク追加処理
 */
async function handleAddTask() {
  const titleInput = document.getElementById("title");
  const estimateInput = document.getElementById("estimate");
  const timeInput = document.getElementById("time");
  const statusMsg = document.getElementById("status-msg");

  const title = titleInput.value.trim();
  const estimateMin = parseInt(estimateInput.value, 10);
  const timeStr = timeInput.value;

  if (!title || !timeStr || isNaN(estimateMin)) {
    alert("タスク名、所要時間、開始時刻をすべて入力してください。");
    return;
  }

  let startAtDate = getTargetDateFromTimeStr(timeStr);
  const now = new Date();

  if (startAtDate < now) {
    const confirmMsg = "すでに過ぎている時刻です。今から 5 分後にセットしますか？";
    if (confirm(confirmMsg)) {
      startAtDate = new Date(now.getTime() + 5 * 60 * 1000);
      const newHours = String(startAtDate.getHours()).padStart(2, '0');
      const newMinutes = String(startAtDate.getMinutes()).padStart(2, '0');
      timeInput.value = `${newHours}:${newMinutes}`;
    } else {
      return;
    }
  }

  const taskId = crypto.randomUUID();
  const newTask = {
    id: taskId,
    title: title,
    estimateMin: estimateMin,
    time: timeInput.value,
    startAt: startAtDate.toISOString(),
    // 新しいフィールド
    status: "todo",
    actualStart: null,
    actualEnd: null,
    snoozedCount: 0,
    interrupted: false,
    selfRating: null
  };

  await saveTaskToStorage(newTask);

  chrome.alarms.create(`task-${taskId}`, {
    when: startAtDate.getTime()
  });

  statusMsg.textContent = `${newTask.time} に「${title}」を予約しました。`;
  setTimeout(() => { statusMsg.textContent = ""; }, 3000);

  titleInput.value = "";
  estimateInput.value = "";
  
  renderTasks();
}

/**
 * タスク一覧描画
 */
function renderTasks() {
  chrome.storage.local.get("tasks", (result) => {
    const tasks = result.tasks || [];
    const taskListEl = document.getElementById("task-list");
    taskListEl.innerHTML = "";

    tasks.sort((a, b) => new Date(a.startAt) - new Date(b.startAt));

    // 今日の日付のものだけ表示（簡易フィルタ）
    const todayStr = new Date().toDateString();
    const todayTasks = tasks.filter(t => new Date(t.startAt).toDateString() === todayStr);

    if (todayTasks.length === 0) {
      taskListEl.innerHTML = '<li class="empty-state">今日のタスクはまだありません</li>';
      return;
    }

    todayTasks.forEach((task) => {
      const li = document.createElement("li");
      li.className = "task-item";
      
      let badgeClass = "status-todo";
      let statusText = "待機中";
      if (task.status === "doing") { badgeClass = "status-doing"; statusText = "進行中"; }
      if (task.status === "done") { badgeClass = "status-done"; statusText = "完了"; }

      const headerHtml = `
        <div class="task-header">
          <div>
            <span class="task-time">${task.time}</span>
            <span class="task-info">${escapeHtml(task.title)} <small>(${task.estimateMin}分)</small></span>
          </div>
          <span class="status-badge ${badgeClass}">${statusText}</span>
        </div>
      `;

      let actionsHtml = "";
      if (task.status === "todo") {
        actionsHtml = `<button class="btn-sm btn-start" onclick="startTask('${task.id}')">開始</button>`;
      } else if (task.status === "doing") {
        actionsHtml = `<button class="btn-sm btn-done" onclick="openRatingModal('${task.id}')">完了</button>`;
      } else if (task.status === "done") {
        actionsHtml = `<small style="color:#6b7280">★${task.selfRating || '-'}</small>`;
      }

      li.innerHTML = `
        ${headerHtml}
        ${actionsHtml ? `<div class="task-actions">${actionsHtml}</div>` : ""}
      `;
      taskListEl.appendChild(li);
    });
  });
}

// Global scope functions for inline onclick (simple for MVP)
window.startTask = async (taskId) => {
  await updateTask(taskId, {
    status: "doing",
    actualStart: new Date().toISOString()
  });
  renderTasks();
};

window.openRatingModal = (taskId) => {
  currentCompletingTaskId = taskId;
  document.getElementById("rating-modal").classList.add("open");
  // Reset fields
  document.querySelectorAll(".rating-btn").forEach(b => b.classList.remove("selected"));
  document.getElementById("interrupted-chk").checked = false;
};

window.closeRatingModal = () => {
  document.getElementById("rating-modal").classList.remove("open");
  currentCompletingTaskId = null;
};

async function submitRating() {
  if (!currentCompletingTaskId) return;

  const selectedBtn = document.querySelector(".rating-btn.selected");
  const rating = selectedBtn ? parseInt(selectedBtn.dataset.val, 10) : 3; // default 3
  const interrupted = document.getElementById("interrupted-chk").checked;

  await updateTask(currentCompletingTaskId, {
    status: "done",
    actualEnd: new Date().toISOString(),
    selfRating: rating,
    interrupted: interrupted
  });

  closeRatingModal();
  renderTasks();
}

/**
 * ユーティリティ
 */
function getTargetDateFromTimeStr(timeStr) {
  const [hours, minutes] = timeStr.split(":").map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date;
}

function saveTaskToStorage(task) {
  return new Promise((resolve) => {
    chrome.storage.local.get("tasks", (result) => {
      const currentTasks = result.tasks || [];
      currentTasks.push(task);
      chrome.storage.local.set({ tasks: currentTasks }, resolve);
    });
  });
}

function updateTask(taskId, updates) {
  return new Promise((resolve) => {
    chrome.storage.local.get("tasks", (result) => {
      const currentTasks = result.tasks || [];
      const index = currentTasks.findIndex(t => t.id === taskId);
      if (index !== -1) {
        currentTasks[index] = { ...currentTasks[index], ...updates };
        chrome.storage.local.set({ tasks: currentTasks }, resolve);
      } else {
        resolve();
      }
    });
  });
}

function escapeHtml(str) {
  if (!str) return "";
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}