// Metro 0.83 uses the synchronous v1 API with both filenames and buffers.
const {readFileSync} = require("node:fs");
const {imageSize} = require("safe-image-size");
module.exports = input => imageSize(typeof input === "string" ? readFileSync(input) : input);
