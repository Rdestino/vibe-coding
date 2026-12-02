// v1.0.0 — Open the side panel from the toolbar action.
chrome.action.onClicked.addListener(async (tab) => {
  try {
    // Call open immediately while Chrome still recognizes the toolbar gesture.
    await chrome.sidePanel.open({ windowId: tab.windowId });
  } catch (error) {
    console.error("Could not open the reading panel.", error);
    return;
  }

  // An open panel needs a fresh count. A newly loaded panel also counts on startup.
  try {
    await chrome.runtime.sendMessage({
      type: "count-page",
      windowId: tab.windowId
    });
  } catch {
    // The panel may still be loading and will count the page when it starts.
  }
});
