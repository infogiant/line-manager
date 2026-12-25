const DEFAULT_DATA = {
  places: [
    { id: "clinic-1", name: "City Care Clinic", type: "Doctor & Clinic", serving: 10, lastToken: 13, queue: [11, 12, 13] },
    { id: "bank-1", name: "Metro Retail Bank", type: "Bank Counter", serving: 24, lastToken: 28, queue: [25, 26, 27, 28] },
    { id: "pharm-1", name: "GreenCross Pharmacy", type: "Pharmacy", serving: 5, lastToken: 7, queue: [6, 7] }
  ],
  myTicket: null
};

let state = JSON.parse(localStorage.getItem("deartell_queue_v1")) || structuredClone(DEFAULT_DATA);
let currentRoute = "home";
let selectedPlaceId = null;
let selectedShift = "Morning";

function saveState() {
  localStorage.setItem("deartell_queue_v1", JSON.stringify(state));
}

// --- DEARTELL BRIDGE ---
window.parent.postMessage({ type: "deartell:ready" }, "*");

function notifyDeartellNav() {
  window.parent.postMessage({
    type: "deartell:navState",
    canGoBack: currentRoute !== "home"
  }, "*");
}

function openSubScreen(route) {
  currentRoute = route;
  document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
  document.getElementById(`screen-${route}`).classList.add("active");
  notifyDeartellNav();

  if (route === "ticket") renderTicket();
  if (route === "admin") renderAdmin();
}

function goBackInsideMiniApp() {
  if (currentRoute !== "home") {
    currentRoute = "home";
    document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
    document.getElementById("screen-home").classList.add("active");
    notifyDeartellNav();
    renderHome();
  }
}

window.addEventListener("message", (event) => {
  if (event.data?.type === "deartell:back") {
    goBackInsideMiniApp();
  }
});

// --- RENDER HOME ---
function renderHome() {
  const list = document.getElementById("place-list");
  list.innerHTML = "";

  state.places.forEach(place => {
    const waiting = place.lastToken - place.serving;
    const item = document.createElement("div");
    item.className = "place-item";
    item.innerHTML = `
      <div class="place-info">
        <h3>${place.name}</h3>
        <div class="place-meta">${place.type} • Serving #${place.serving}</div>
      </div>
      <span class="pill">${waiting} waiting</span>
    `;
    item.onclick = () => startBooking(place.id);
    list.appendChild(item);
  });

  const banner = document.getElementById("active-ticket-banner");
  if (state.myTicket) {
    const place = state.places.find(p => p.id === state.myTicket.placeId);
    const ahead = Math.max(0, state.myTicket.number - place.serving);
    banner.classList.remove("hidden");
    document.getElementById("banner-place").textContent = place.name;
    document.getElementById("banner-status").textContent =
      `Token #${state.myTicket.number} • ${ahead === 0 ? "It's your turn!" : ahead + " ahead of you"}`;
  } else {
    banner.classList.add("hidden");
  }
}

// --- BOOKING FLOW ---
function startBooking(placeId) {
  selectedPlaceId = placeId;
  const place = state.places.find(p => p.id === placeId);
  document.getElementById("book-place-name").textContent = place.name;
  document.getElementById("book-place-type").textContent = `${place.type} • Serving #${place.serving}`;
  openSubScreen("book");
}

function selectShift(shift) {
  selectedShift = shift;
  document.querySelectorAll(".shift-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.shift === shift);
  });
}

function confirmBooking() {
  const nameInput = document.getElementById("visitor-name").value.trim() || "Guest Visitor";
  const noteInput = document.getElementById("visitor-note").value.trim();
  const place = state.places.find(p => p.id === selectedPlaceId);

  place.lastToken += 1;
  place.queue.push(place.lastToken);

  state.myTicket = {
    placeId: place.id,
    number: place.lastToken,
    name: nameInput,
    note: noteInput,
    shift: selectedShift,
    notifiedThreeAway: false
  };

  saveState();
  openSubScreen("ticket");
}

// --- TICKET & 3-AWAY ALERT ---
function renderTicket() {
  if (!state.myTicket) return goBackInsideMiniApp();
  const place = state.places.find(p => p.id === state.myTicket.placeId);
  const ahead = Math.max(0, state.myTicket.number - place.serving);

  document.getElementById("ticket-place-name").textContent = place.name;
  document.getElementById("ticket-shift").textContent = `${state.myTicket.shift} Shift`;
  document.getElementById("ticket-number").textContent = `#${state.myTicket.number}`;
  document.getElementById("ticket-visitor").textContent = state.myTicket.name;
  document.getElementById("ticket-serving").textContent = `#${place.serving}`;
  document.getElementById("ticket-ahead").textContent = ahead;

  const badge = document.getElementById("ticket-status-badge");
  const notifyState = document.getElementById("notify-state");

  if (ahead === 0) {
    badge.textContent = "Your Turn Now!";
    badge.style.background = "#16a34a";
  } else if (ahead <= 3) {
    badge.textContent = "Get Ready — Almost Your Turn";
    badge.style.background = "#d97706";
  } else {
    badge.textContent = "Waiting in Queue";
    badge.style.background = "#2563eb";
  }

  if (ahead <= 3 && !state.myTicket.notifiedThreeAway) {
    state.myTicket.notifiedThreeAway = true;
    saveState();
    triggerDeartellChatAlert(place.name, state.myTicket.number, ahead);
  }

  notifyState.textContent = state.myTicket.notifiedThreeAway ? "Sent to Chat" : "Armed";
}

function triggerDeartellChatAlert(placeName, tokenNum, ahead) {
  const toast = document.getElementById("chat-toast");
  const msg = document.getElementById("toast-msg");
  const link = document.getElementById("toast-chat-link");

  msg.textContent = `${placeName}: Token #${tokenNum} is ${ahead} away!`;
  link.href = `deartell://chat?place=${encodeURIComponent(placeName)}&token=${tokenNum}`;
  toast.classList.remove("hidden");

  // Also notify parent container in case Deartell listens for chat events
  window.parent.postMessage({
    type: "deartell:notify",
    title: placeName,
    body: `Your token #${tokenNum} is ${ahead} visitors away.`
  }, "*");

  setTimeout(() => toast.classList.add("hidden"), 6000);
}

function simulateNextTurn() {
  if (!state.myTicket) return;
  const place = state.places.find(p => p.id === state.myTicket.placeId);
  if (place.serving < state.myTicket.number) {
    place.serving += 1;
    place.queue = place.queue.filter(n => n > place.serving);
    saveState();
    renderTicket();
  }
}

function cancelMyToken() {
  state.myTicket = null;
  saveState();
  goBackInsideMiniApp();
}

// --- STAFF ADMIN ---
function renderAdmin() {
  const select = document.getElementById("admin-place-select");
  if (select.options.length === 0) {
    state.places.forEach(p => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name;
      select.appendChild(opt);
    });
  }

  const place = state.places.find(p => p.id === select.value) || state.places[0];
  document.getElementById("admin-serving").textContent = `#${place.serving}`;
  document.getElementById("admin-waiting").textContent = place.queue.length;

  const list = document.getElementById("admin-queue-list");
  list.innerHTML = place.queue.length === 0
    ? `<div class="card"><p class="subtitle">No visitors waiting right now.</p></div>`
    : place.queue.map(num => `
        <div class="place-item">
          <div class="place-info">
            <h3>Token #${num}</h3>
            <div class="place-meta">${state.myTicket && state.myTicket.placeId === place.id && state.myTicket.number === num ? state.myTicket.name + " (You)" : "Walk-in Visitor"}</div>
          </div>
          <span class="pill">Waiting</span>
        </div>
      `).join("");
}

function adminCallNext() {
  const select = document.getElementById("admin-place-select");
  const place = state.places.find(p => p.id === select.value);
  if (place.queue.length > 0) {
    place.serving = place.queue.shift();
    saveState();
    renderAdmin();
  }
}

function resetDemoData() {
  state = structuredClone(DEFAULT_DATA);
  saveState();
  goBackInsideMiniApp();
}

// Initial render
renderHome();
