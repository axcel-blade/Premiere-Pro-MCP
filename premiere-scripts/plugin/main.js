const { startBridge } = require("./bridge.js");

/** @param {string} id @param {string} text */
function show(id, text) {
  const element = document.getElementById(id);
  if (element) element.textContent = text;
}

startBridge({
  onState: (text) => show("state", text),
  onCommand: (text) => show("last", text),
});
