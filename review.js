import { GoogleGenAI, Type } from "@google/genai";

// Initialize Gemini API
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

document.getElementById("start-review-btn").addEventListener("click", handleReview);

async function handleReview() {
  const btn = document.getElementById("start-review-btn");
  const loading = document.getElementById("loading");
  const resultArea = document.getElementById("result-area");

  btn.disabled = true;
  loading.style.display = "block";
  resultArea.style.display = "none";

  try {
    // 1. Get Today's Tasks
    const tasks = await getTodayTasks();
    if (tasks.length === 0) {
      alert("今日のタスクが見つかりませんでした。");
      btn.disabled = false;
      loading.style.display = "none";
      return;
    }

    // 2. Prepare Data for AI
    const reviewData = {
      date: new Date().toISOString().split("T")[0],
      tasks: tasks.map(t => ({
        title: t.title,
        estimateMin: t.estimateMin,
        plannedStart: t.startAt,
        actualStart: t.actualStart,
        actualEnd: t.actualEnd,
        status: t.status,
        snoozedCount: t.snoozedCount,
        selfRating: t.selfRating,
        interrupted: t.interrupted
      }))
    };

    // 3. Call Gemini API
    // Note: Replaces the external backend call request with direct SDK usage for better functionality in this environment.
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `
        Analyze the following daily task log and provide a productivity review.
        Be a strict but encouraging coach.
        Language: Japanese.
        
        Task Log:
        ${JSON.stringify(reviewData, null, 2)}
      `,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            score: { type: Type.INTEGER, description: "Score out of 100 based on completion and focus." },
            summary: { type: Type.STRING, description: "Overall summary of the day." },
            goodPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
            issues: { type: Type.ARRAY, items: { type: Type.STRING } },
            nextActions: { type: Type.ARRAY, items: { type: Type.STRING } }
          },
          required: ["score", "summary", "goodPoints", "issues", "nextActions"]
        }
      }
    });

    // 4. Parse and Render
    const feedback = JSON.parse(response.text);
    renderResult(feedback);

  } catch (err) {
    console.error(err);
    alert("AI分析中にエラーが発生しました。\nAPI Keyの設定などを確認してください。");
  } finally {
    btn.disabled = false;
    loading.style.display = "none";
  }
}

function renderResult(data) {
  const resultArea = document.getElementById("result-area");
  document.getElementById("score").textContent = data.score;
  document.getElementById("summary").textContent = data.summary;

  const renderList = (id, items) => {
    const ul = document.getElementById(id);
    ul.innerHTML = "";
    items.forEach(text => {
      const li = document.createElement("li");
      li.textContent = text;
      ul.appendChild(li);
    });
  };

  renderList("good-points", data.goodPoints);
  renderList("issues", data.issues);
  renderList("next-actions", data.nextActions);

  resultArea.style.display = "block";
}

function getTodayTasks() {
  return new Promise((resolve) => {
    chrome.storage.local.get("tasks", (result) => {
      const allTasks = result.tasks || [];
      const todayStr = new Date().toDateString();
      // Filter for today's tasks
      const todayTasks = allTasks.filter(t => new Date(t.startAt).toDateString() === todayStr);
      resolve(todayTasks);
    });
  });
}
