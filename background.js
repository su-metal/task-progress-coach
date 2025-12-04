// background.js

// インストール時に古いアラームをクリアし、デイリーレビューのアラームをセットする
chrome.runtime.onInstalled.addListener(() => {
  console.log("Extension Installed: Clearing all old alarms and setting schedule.");
  chrome.alarms.clearAll(() => {
    scheduleDailyReview();
  });
});

// アラーム発火時のイベントリスナー
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name.startsWith("task-")) {
    handleTaskAlarm(alarm.name);
  } else if (alarm.name === "daily-review") {
    handleDailyReviewAlarm();
  }
});

// 通知がクリックされたときのイベントリスナー
chrome.notifications.onClicked.addListener((notificationId) => {
  if (notificationId === "daily-review-notification") {
    // レビューページを開く
    chrome.tabs.create({ url: "review.html" });
  }
});

/**
 * 毎日23:00に通知するためのアラームをセットする
 */
function scheduleDailyReview() {
  const now = new Date();
  const nextReview = new Date();
  nextReview.setHours(23, 0, 0, 0);

  // すでに23時を過ぎていれば明日の23時に設定
  if (now >= nextReview) {
    nextReview.setDate(nextReview.getDate() + 1);
  }

  chrome.alarms.create("daily-review", {
    when: nextReview.getTime(),
    periodInMinutes: 24 * 60 // 毎日繰り返し
  });
  console.log(`Daily review scheduled for: ${nextReview.toLocaleString()}`);
}

/**
 * デイリーレビューのアラーム処理
 */
function handleDailyReviewAlarm() {
  chrome.notifications.create("daily-review-notification", {
    type: "basic",
    iconUrl: "icon128.png",
    title: "今日の振り返り",
    message: "今日のタスク実行をAIと一緒に振り返りましょう (クリックして開始)",
    priority: 2,
    requireInteraction: true // ユーザーがクリックするまで消えないようにする
  });
}

/**
 * アラーム名からタスクIDを特定し、通知と音声読み上げを行う関数
 * @param {string} alarmName - "task-<UUID>" 形式の名前
 */
function handleTaskAlarm(alarmName) {
  // ローカルストレージから全タスクを取得
  chrome.storage.local.get("tasks", (result) => {
    const tasks = result.tasks || [];
    // ID部分を抽出 ("task-" の後ろ)
    const taskId = alarmName.replace("task-", "");
    
    // 該当するタスクを検索
    const task = tasks.find((t) => t.id === taskId);

    if (task) {
      // 完了済みのタスクなら通知しない
      if (task.status === "done") return;

      // メッセージの作成
      const message = `そろそろ『${task.title}』の時間だよ。${task.estimateMin}分だけ集中しよう。`;

      // 1. デスクトップ通知を表示
      chrome.notifications.create({
        type: "basic",
        iconUrl: "icon128.png",
        title: "タスク開始の時間です",
        message: message,
        priority: 2
      });

      // 2. 音声読み上げ (TTS)
      chrome.tts.speak(message, {
        lang: "ja-JP",
        rate: 1.0
      });
      
      console.log(`Alarm triggered for task: ${task.title}`);
    } else {
      console.warn(`Task not found for alarm: ${alarmName}`);
    }
  });
}