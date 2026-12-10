const fs = require('fs');
const path = require('path');
const {
  AndroidConfig,
  IOSConfig,
  withAndroidManifest,
  withDangerousMod,
  withInfoPlist,
  withXcodeProject,
} = require('expo/config-plugins');

const SWIFT_APP_INTENTS = `import Foundation
import UIKit
#if canImport(AppIntents)
import AppIntents

@available(iOS 16.0, *)
struct DayBuddyAddTaskIntent: AppIntent {
  static var title: LocalizedStringResource = "Set a task reminder"
  static var description = IntentDescription("Create a task reminder in DayBuddy for a specific time.")
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Task")
  var taskTitle: String?

  @Parameter(title: "Time")
  var reminderTime: String?

  static var parameterSummary: some ParameterSummary {
    Summary("Set a task reminder \\(\\.$taskTitle) for \\(\\.$reminderTime)")
  }

  @MainActor
  func perform() async throws -> some IntentResult {
    var components = URLComponents()
    components.scheme = "daybuddy"
    components.host = "add-task"
    var items: [URLQueryItem] = []
    if let taskTitle = taskTitle, !taskTitle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      items.append(URLQueryItem(name: "title", value: taskTitle))
    }
    if let reminderTime = reminderTime, !reminderTime.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      items.append(URLQueryItem(name: "time", value: reminderTime))
    }
    if !items.isEmpty {
      components.queryItems = items
    }
    if let url = components.url {
      await UIApplication.shared.open(url)
    }
    return .result()
  }
}

@available(iOS 16.0, *)
struct DayBuddyOpenStatsIntent: AppIntent {
  static var title: LocalizedStringResource = "Show productivity stats"
  static var description = IntentDescription("Open your DayBuddy productivity score and progress graph.")
  static var openAppWhenRun: Bool = true

  @MainActor
  func perform() async throws -> some IntentResult {
    if let url = URL(string: "daybuddy://stats") {
      await UIApplication.shared.open(url)
    }
    return .result()
  }
}

@available(iOS 16.0, *)
struct DayBuddyAppShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: DayBuddyAddTaskIntent(),
      phrases: [
        "Set a task reminder in \\(.applicationName)",
        "Add a task in \\(.applicationName)",
        "Remind me in \\(.applicationName)"
      ]
    )
    AppShortcut(
      intent: DayBuddyOpenStatsIntent(),
      phrases: [
        "Show my stats in \\(.applicationName)",
        "Check productivity score in \\(.applicationName)"
      ]
    )
  }
}
#endif
`;

const ANDROID_SHORTCUTS_XML = `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
  <capability android:name="actions.intent.CREATE_THING">
    <intent
      android:action="android.intent.action.VIEW"
      android:targetPackage="com.varjiis.daybuddy">
      <url-template android:value="daybuddy://add-task{?title}" />
      <parameter android:name="thing.name" android:key="title" />
    </intent>
  </capability>

  <capability android:name="actions.intent.OPEN_APP_FEATURE">
    <intent
      android:action="android.intent.action.VIEW"
      android:targetPackage="com.varjiis.daybuddy">
      <url-template android:value="daybuddy://{feature}" />
      <parameter android:name="feature" android:key="feature" />
    </intent>
  </capability>

  <shortcut
    android:shortcutId="add_task"
    android:enabled="true"
    android:shortcutShortLabel="@string/shortcut_add_task_short"
    android:shortcutLongLabel="@string/shortcut_add_task_long">
    <intent
      android:action="android.intent.action.VIEW"
      android:data="daybuddy://add-task" />
    <capability-binding android:key="actions.intent.CREATE_THING" />
  </shortcut>

  <shortcut
    android:shortcutId="view_stats"
    android:enabled="true"
    android:shortcutShortLabel="@string/shortcut_stats_short"
    android:shortcutLongLabel="@string/shortcut_stats_long">
    <intent
      android:action="android.intent.action.VIEW"
      android:data="daybuddy://stats" />
    <capability-binding android:key="actions.intent.OPEN_APP_FEATURE">
      <parameter-binding
        android:key="feature"
        android:value="stats" />
    </capability-binding>
  </shortcut>
</shortcuts>
`;

const ANDROID_STRINGS_VOICE_XML = `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <string name="shortcut_add_task_short">Add task</string>
  <string name="shortcut_add_task_long">Set a task reminder</string>
  <string name="shortcut_stats_short">Stats</string>
  <string name="shortcut_stats_long">View productivity stats</string>
</resources>
`;

function withVoiceAssistantIOS(config) {
  config = withInfoPlist(config, (cfg) => {
    cfg.modResults.NSSiriUsageDescription =
      cfg.modResults.NSSiriUsageDescription ||
      'DayBuddy uses Siri to let you create task reminders hands-free.';
    const existingTypes = Array.isArray(cfg.modResults.NSUserActivityTypes)
      ? cfg.modResults.NSUserActivityTypes
      : [];
    if (!existingTypes.includes('com.varjiis.daybuddy.addTask')) {
      existingTypes.push('com.varjiis.daybuddy.addTask');
    }
    cfg.modResults.NSUserActivityTypes = existingTypes;
    return cfg;
  });

  config = withXcodeProject(config, (cfg) => {
    const projectRoot = cfg.modRequest.projectRoot;
    const projectName = cfg.modRequest.projectName;
    if (!projectName) return cfg;

    const sourceRoot = IOSConfig.Paths.getSourceRoot(projectRoot);
    const destPath = path.join(sourceRoot, 'DayBuddyAppIntents.swift');
    fs.writeFileSync(destPath, SWIFT_APP_INTENTS, 'utf8');

    const filePath = `${projectName}/DayBuddyAppIntents.swift`;
    if (!cfg.modResults.hasFile(filePath)) {
      cfg.modResults = IOSConfig.XcodeUtils.addBuildSourceFileToGroup({
        filepath: filePath,
        groupName: projectName,
        project: cfg.modResults,
      });
    }
    return cfg;
  });

  return config;
}

function withVoiceAssistantAndroid(config) {
  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const resDir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
      );
      const xmlDir = path.join(resDir, 'xml');
      const valuesDir = path.join(resDir, 'values');
      fs.mkdirSync(xmlDir, { recursive: true });
      fs.mkdirSync(valuesDir, { recursive: true });

      const pkg = cfg.android?.package || 'com.varjiis.daybuddy';
      const shortcutsContent = ANDROID_SHORTCUTS_XML.replace(
        /com\.varjiis\.daybuddy/g,
        pkg,
      );
      fs.writeFileSync(path.join(xmlDir, 'shortcuts.xml'), shortcutsContent, 'utf8');
      fs.writeFileSync(
        path.join(valuesDir, 'strings_voice.xml'),
        ANDROID_STRINGS_VOICE_XML,
        'utf8',
      );
      return cfg;
    },
  ]);

  config = withAndroidManifest(config, (cfg) => {
    const mainActivity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    if (!Array.isArray(mainActivity['meta-data'])) {
      mainActivity['meta-data'] = [];
    }
    const existingMeta = mainActivity['meta-data'].find(
      (item) => item?.$?.['android:name'] === 'android.app.shortcuts',
    );
    if (!existingMeta) {
      mainActivity['meta-data'].push({
        $: {
          'android:name': 'android.app.shortcuts',
          'android:resource': '@xml/shortcuts',
        },
      });
    }
    return cfg;
  });

  return config;
}

/**
 * Configures iOS Siri AppIntents and Android Google Assistant App Actions / shortcuts.xml.
 */
module.exports = function withVoiceAssistant(config) {
  config = withVoiceAssistantIOS(config);
  config = withVoiceAssistantAndroid(config);
  return config;
};
