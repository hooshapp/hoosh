/** Opt-in Play packaging. Sign only the final AAB. Metro never needs upload credentials. */
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { buildEnvironment, validatePublicConfig } from './android-standalone.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const android = join(root, 'apps/mobile/android');
// iOS and Play share this service. Its historical name predates production use.
const sharedApi = 'https://hoosh-api-staging.onrender.com';
const sharedProject = 'eaisvwqfbgdkzdfmxkvm';
function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}
export function playConfig(values, rehearsal = false) {
  const publicConfig = validatePublicConfig(values);
  const api = publicConfig.EXPO_PUBLIC_API_BASE_URL;
  const host = new URL(api).hostname;
  requireValue(api === 'https://' + host && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(host), 'A canonical public HTTPS origin is required.');
  const id = values.HOOSH_PLAY_PACKAGE;
  requireValue(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(id) && !id.endsWith('.dev'), 'Provide the approved package ID.');
  if (rehearsal) {
    requireValue(id === 'com.hoosh.rehearsal' && api === sharedApi, 'Rehearsal is isolated to the staging service.');
  } else {
    const shared = api === sharedApi && values.HOOSH_APPROVED_AUTH_PROJECT === sharedProject;
    const testHost = /(^|[.-])(staging|dev|test|localhost|local|invalid|example|rehearsal)([.-]|$)/.test(host);
    requireValue((shared || !testHost) && !id.endsWith('.rehearsal') && !id.startsWith('com.example.'),
      'Rejecting test identity, unapproved host or mismatched shared project.');
    requireValue(values.HOOSH_APPROVED_AUTH_PROJECT && publicConfig.EXPO_PUBLIC_SUPABASE_URL ===
      'https://' + values.HOOSH_APPROVED_AUTH_PROJECT + '.supabase.co', 'Check the approved Supabase project.');
  }
  requireValue(/^[1-9]\d{0,9}$/.test(values.HOOSH_PLAY_VERSION_CODE) &&
    Number(values.HOOSH_PLAY_VERSION_CODE) <= 2100000000, 'Invalid Play version code.');
  requireValue(/^\d+\.\d+\.\d+$/.test(values.HOOSH_PLAY_VERSION_NAME) &&
    values.HOOSH_PLAY_VERSION_NAME !== '0.0.0', 'Supply a release version name.');
  const direct = values.EXPO_PUBLIC_HOOSH_DIRECT_GOOGLE ?? 'false';
  requireValue(['true', 'false'].includes(direct), 'Invalid direct Google switch.');
  requireValue(publicConfig.EXPO_PUBLIC_HOOSH_VERIFICATION_PAGE === 'false' &&
    publicConfig.EXPO_PUBLIC_APPLE_NATIVE_ENABLED === 'false', 'Do not enable staging verification or native Apple login for Play.');
  return { ...publicConfig, EXPO_PUBLIC_HOOSH_DIRECT_GOOGLE: direct,
    EXPO_PUBLIC_HOOSH_ANDROID_CALLBACK: api + '/auth/callback',
    HOOSH_PLAY_PACKAGE: id, HOOSH_PLAY_HOST: host,
    HOOSH_PLAY_VERSION_CODE: values.HOOSH_PLAY_VERSION_CODE, HOOSH_PLAY_VERSION_NAME: values.HOOSH_PLAY_VERSION_NAME };
}
function run(command, args, env, quiet = false) {
  const result = spawnSync(command, args, { cwd: root, env, stdio: quiet ? 'pipe' : 'inherit', maxBuffer: 16 * 1024 * 1024 });
  requireValue(result.status === 0, 'Packaging command failed (' + command.split('/').pop() + ').');
  return result.stdout;
}
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
function main() {
  const args = process.argv.slice(2);
  const rehearsal = args.length === 1 && args[0] === '--rehearsal';
  requireValue(rehearsal || (args.length === 2 && args[0] === '--env-file'), 'Use --rehearsal or --env-file PATH.');
  const values = rehearsal ? {
    ...parseEnv(readFileSync(join(root, 'apps/mobile/.env'), 'utf8')),
    HOOSH_PLAY_PACKAGE: 'com.hoosh.rehearsal', HOOSH_PLAY_VERSION_CODE: '1', HOOSH_PLAY_VERSION_NAME: '1.0.0',
    EXPO_PUBLIC_API_BASE_URL: sharedApi, EXPO_PUBLIC_HOOSH_DIRECT_GOOGLE: 'false',
    EXPO_PUBLIC_HOOSH_VERIFICATION_PAGE: 'false', EXPO_PUBLIC_GOOGLE_ENABLED: 'false',
  } : parseEnv(readFileSync(resolve(args[1]), 'utf8'));
  const config = playConfig(values, rehearsal);
  const base = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !/^(HOOSH_|EXPO_PUBLIC_|OPENAI_|SUPABASE_|DATABASE_URL|MIGRATION_DATABASE_URL)/.test(key)));
  const env = { ...buildEnvironment(base, config), ...config };
  requireValue(env.JAVA_HOME && env.ANDROID_HOME, 'Set JAVA_HOME and ANDROID_HOME.');
  const temp = mkdtempSync(join(tmpdir(), 'hoosh-play-'));
  try {
    const keytool = join(env.JAVA_HOME, 'bin/keytool');
    const store = rehearsal ? join(temp, 'temporary.p12') : process.env.HOOSH_UPLOAD_STORE;
    const alias = rehearsal ? 'rehearsal' : process.env.HOOSH_UPLOAD_ALIAS;
    const password = rehearsal ? randomBytes(30).toString('hex') : process.env.HOOSH_UPLOAD_STORE_PASSWORD;
    const keypass = rehearsal ? password : process.env.HOOSH_UPLOAD_KEY_PASSWORD;
    requireValue(store && isAbsolute(store) && alias && password && keypass, 'Missing upload credentials.');
    if (!rehearsal) {
      requireValue(!realpathSync(store).startsWith(root), 'Keep the upload keystore outside the checkout.');
      requireValue(!run('git', ['status', '--porcelain', '--untracked-files=no'], base, true).length,
        'Commit tracked changes before building the release candidate.');
    }
    const signing = { ...base, STORE_PASSWORD: password, KEY_PASSWORD: keypass };
    const key = ['-keystore', store, '-storepass:env', 'STORE_PASSWORD'];
    if (rehearsal) run(keytool, ['-genkeypair', ...key, '-alias', alias, '-dname', 'CN=Hoosh Rehearsal',
      '-keyalg', 'RSA', '-keysize', '3072', '-validity', '2', '-noprompt'], signing, true);
    const cert = run(keytool, ['-exportcert', ...key, '-alias', alias], signing, true);
    const fingerprint = sha(cert);
    if (!rehearsal) {
      requireValue(fingerprint === values.HOOSH_UPLOAD_CERT_SHA256?.replaceAll(':', '').toLowerCase(),
        'The upload certificate does not match the approved fingerprint.');
      const description = run(keytool, ['-list', '-v', ...key, '-alias', alias], signing, true).toString();
      requireValue(!/Android Debug|Hoosh Rehearsal/i.test(description), 'A test certificate cannot sign a Play upload.');
    }
    const gradle = join(android, 'gradlew');
    const flags = ['-p', android, '-PhooshPlay=true', '--max-workers=4', '--console=plain'];
    run(gradle, [...flags, ':app:createBundleReleaseJsAndAssets', '--rerun-tasks'], env);
    run(gradle, [...flags, ':app:bundleRelease'], env);
    const out = join(android, 'app/build/outputs', rehearsal ? 'play-rehearsal' : 'play-upload');
    mkdirSync(out, { recursive: true });
    const from = join(android, 'app/build/outputs/bundle/release/app-release.aab');
    requireValue(existsSync(from), 'Gradle did not produce an AAB.');
    const signed = join(out, 'candidate.aab.tmp');
    run(join(env.JAVA_HOME, 'bin/jarsigner'), [...key, '-keypass:env', 'KEY_PASSWORD',
      '-signedjar', signed, from, alias], signing, true);
    run(join(env.JAVA_HOME, 'bin/jarsigner'), ['-verify', signed], base, true);
    const signer = run(keytool, ['-printcert', '-rfc', '-jarfile', signed], base, true)
      .toString().match(/-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/);
    requireValue(signer && sha(Buffer.from(signer[1], 'base64')) === fingerprint, 'Unexpected bundle signer.');
    run('python3', ['scripts/inspect-android-play.py', signed], env);
    const report = { rehearsal, package: config.HOOSH_PLAY_PACKAGE, version: config.HOOSH_PLAY_VERSION_NAME,
      code: config.HOOSH_PLAY_VERSION_CODE, callback: config.EXPO_PUBLIC_HOOSH_ANDROID_CALLBACK,
      directGoogle: config.EXPO_PUBLIC_HOOSH_DIRECT_GOOGLE, sha256: sha(readFileSync(signed)),
      certificateSha256: fingerprint, source: run('git', ['rev-parse', 'HEAD'], base, true).toString().trim(),
      trackedChanges: Boolean(run('git', ['status', '--porcelain', '--untracked-files=no'], base, true).length) };
    renameSync(signed, join(out, rehearsal ? 'rehearsal-only.aab' : 'hoosh-upload.aab'));
    writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(rehearsal ? 'Rehearsal passed. Temporary signer discarded. Never upload this file.' : 'Signed upload bundle verified locally.');
  } finally { rmSync(temp, { recursive: true, force: true }); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
