// Local QA only. Never include identifiers, credentials, or exception messages.
let pending = Promise.resolve();
export function recordCleanupStage(stage: string) {
  pending = pending.then(async () => {
    const fs = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
    if (fs.cacheDirectory) await fs.writeAsStringAsync(fs.cacheDirectory + 'cleanup-stage.txt', stage);
  }).catch(() => undefined);
}
