const { copyFileSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

module.exports = (config) => withDangerousMod(config, ['ios', (mod) => {
  // Expo Widgets owns the ActivityAttributes type shared by the app and widget.
  // Scheduled requests must use that type so they render through the same widget extension.
  const ios = path.join(path.dirname(require.resolve('expo-widgets/package.json', {
    paths: [mod.modRequest.projectRoot],
  })), 'ios');
  const modulePath = path.join(ios, 'WidgetsModule.swift');
  const source = readFileSync(modulePath, 'utf8');
  const anchor = '    Name("ExpoWidgets")\n';
  if (source.split(anchor).length !== 2) throw new Error('Vérifier la compatibilité des Tableaux Live avec Expo Widgets');
  copyFileSync(path.join(__dirname, 'MaineScheduledBoards.swift'), path.join(ios, 'MaineScheduledBoards.swift'));
  if (!source.includes('AsyncFunction("syncMaineBoards")')) {
    writeFileSync(modulePath, source.replace(anchor, `${anchor}
    AsyncFunction("syncMaineBoards") { (payload: String, foreground: Bool) in
      return await MaineScheduledBoards.sync(payload, foreground: foreground)
    }
`));
  }
  return mod;
}]);
