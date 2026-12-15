/** @import { Command } from "./types.js" */

/** Every command the server can ask for. @type {Record<string, Command>} */
const commands = {
  ...require("./project.js").commands,
  ...require("./sequence.js").commands,
  ...require("./timeline.js").commands,
  ...require("./effects.js").commands,
  ...require("./output.js").commands,
};

module.exports = { commands };
