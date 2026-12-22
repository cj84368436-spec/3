// Expo CLI 54 extracts a local file or passes extract() as a Node pipeline sink.
// tar 8 takes an async iterable as input instead of returning a writable.
const tar = require('safe-tar');
function extract(options, files) {
  if (options.file || options.input) return tar.extract(options, files);
  return async input => tar.extract({...options, input}, files);
}
module.exports = {...tar, extract, x:extract};
