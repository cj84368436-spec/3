// query-string 7 calls the CommonJS export directly. The maintained decoder is ESM.
const decoder = require("safe-uri-decoder");
module.exports = decoder.default ?? decoder;
