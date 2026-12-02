// v1.0.0 — Measure the active page and save one local note per URL.
const WORDS_PER_MINUTE = 225;
const numberFormat = new Intl.NumberFormat();
const scanStatus = document.getElementById("scan-status");
const pageDetails = document.getElementById("page-details");
const pageNote = document.getElementById("page-note");
const noteStatus = document.getElementById("note-status");

let panelWindowId;
let activeTabId;
let currentPageUrl;
let scanVersion = 0;

// Chrome copies this function into the page, so it uses only page-local values.
function measurePage() {
  const text = document.body?.innerText ?? "";
  const words = new Intl.Segmenter(undefined, { granularity: "word" });
  let wordCount = 0;
  for (const word of words.segment(text)) {
    if (word.isWordLike) wordCount += 1;
  }

  return {
    url: location.href,
    title: document.title,
    wordCount,
    linkCount: document.querySelectorAll("a[href], area[href]").length,
    imageCount: document.images.length,
    // An empty alt attribute is valid for a decorative image.
    missingAltCount: document.querySelectorAll("img:not([alt])").length
  };
}

function showPage(page) {
  document.getElementById("page-title").textContent = page.title || "Current page";
  document.getElementById("page-url").textContent = page.url;
  document.getElementById("word-count").textContent = numberFormat.format(page.wordCount);
  document.getElementById("link-count").textContent = numberFormat.format(page.linkCount);
  document.getElementById("image-count").textContent = numberFormat.format(page.imageCount);
  document.getElementById("missing-alt-count").textContent = numberFormat.format(page.missingAltCount);
  const minutes = page.wordCount / WORDS_PER_MINUTE;
  document.getElementById("reading-time").textContent =
    minutes > 0 && minutes < 1 ? "Under 1 min" : `${numberFormat.format(Math.ceil(minutes))} min`;

  currentPageUrl = page.url;
  pageNote.disabled = false;
  noteStatus.textContent = "";
  try {
    pageNote.value = localStorage.getItem(currentPageUrl) ?? "";
  } catch {
    pageNote.value = "";
    pageNote.disabled = true;
    noteStatus.textContent = "Local notes are unavailable.";
  }

  pageDetails.hidden = false;
  scanStatus.textContent = "";
}

async function countActivePage() {
  // Ignore earlier results if the user switched tabs or navigated mid-scan.
  const version = ++scanVersion;
  currentPageUrl = undefined;
  pageDetails.hidden = true;
  scanStatus.textContent = "Checking the current tab…";

  try {
    const [tab] = await chrome.tabs.query({ active: true, windowId: panelWindowId });
    if (version !== scanVersion) return;
    activeTabId = tab?.id;
    if (activeTabId === undefined) {
      scanStatus.textContent = "Open a web page to get started.";
      return;
    }
    if (tab.status === "loading") {
      scanStatus.textContent = "Waiting for the page to load…";
      return;
    }

    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: activeTabId },
      func: measurePage
    });
    if (version === scanVersion) showPage(result);
  } catch {
    if (version === scanVersion) {
      scanStatus.textContent = "Click the toolbar icon to count this page. Chrome restricts access to some pages, including its settings.";
    }
  }
}

// Save as the user types so switching pages cannot leave an unsaved note.
pageNote.addEventListener("input", () => {
  if (!currentPageUrl) return;
  try {
    if (pageNote.value === "") {
      localStorage.removeItem(currentPageUrl);
    } else {
      localStorage.setItem(currentPageUrl, pageNote.value);
    }
    noteStatus.textContent = "Saved on this device.";
  } catch {
    noteStatus.textContent = "Could not save this note.";
  }
});

// If two Chrome windows show the same URL, reflect edits from either panel.
window.addEventListener("storage", (event) => {
  if (currentPageUrl && event.storageArea === localStorage && event.key === currentPageUrl) {
    pageNote.value = event.newValue ?? "";
    noteStatus.textContent = "Saved on this device.";
  }
});

async function start() {
  // A global side panel belongs to a window. Follow only that window's active tab.
  const panelWindow = await chrome.windows.getCurrent();
  panelWindowId = panelWindow.id;

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "count-page" && message.windowId === panelWindowId) {
      void countActivePage();
    }
  });
  chrome.tabs.onActivated.addListener(({ windowId }) => {
    if (windowId === panelWindowId) void countActivePage();
  });
  chrome.tabs.onUpdated.addListener((tabId, changes) => {
    if (tabId === activeTabId && (changes.status || changes.url)) {
      void countActivePage();
    }
  });
  chrome.tabs.onReplaced.addListener((_addedTabId, removedTabId) => {
    if (removedTabId === activeTabId) void countActivePage();
  });

  await countActivePage();
}

start().catch(() => {
  scanStatus.textContent = "Could not find the current Chrome window.";
});
