module.exports = function (api) {
  api.cache(true);
  // babel-preset-expo adds the worklets (Reanimated) plugin itself when the
  // package is installed, and supplies its own runtime helpers.
  return {
    presets: ['babel-preset-expo'],
  };
};
