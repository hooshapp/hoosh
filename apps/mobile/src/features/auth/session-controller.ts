import type { AuthAccountActions, AuthSessionPort, AuthSnapshot, SignOutResult } from '@disconnect/contracts';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import type { SignupNameDraft } from '@/features/account/signup-name-handoff';
import type { RequestAccount } from '@/infrastructure/api/types';
import type { AuthRuntime } from '@/infrastructure/auth/supabase';
import { INITIAL_LINK_STATE, type LinkState, type PendingLink, type SocialProvider, callbackBase, callbackKey, parsePendingLink, validateCallback } from './link-flow';
import { AuthUnavailableError } from '../../infrastructure/auth/errors';

// Existing accounts predate the first required signup review.
const REVIEW_ROLLOUT = Date.parse('2026-12-20T03:03:00Z');
const DOCUMENT_VERSION = '2026-12-20.1';

function sessionIdentity(session: Session) {
  // session_id is routing metadata only. The backend must verify access tokens.
  let sid = '';
  try {
    const payload = session.access_token.split('.')[1];
    const parsed: unknown = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    if (parsed && typeof parsed === 'object' && 'session_id' in parsed && typeof parsed.session_id === 'string') sid = parsed.session_id;
  } catch { /* An opaque test/provider token can still be refreshed through the SDK. */ }
  return { key: `${session.user.id}:${sid}`, sid };
}

function createdDuringSignIn(session: Session, startedAt: number) {
  const createdAt = Date.parse(session.user.created_at);
  return createdAt >= Math.floor(startedAt / 1000) * 1000 && createdAt <= Date.now();
}
const ownerID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

/** Auth owns tokens internally; subscribers only see the canonical safe snapshot. */
export class SessionController implements AuthSessionPort, AuthAccountActions {
  private snapshot: AuthSnapshot = { status: 'bootstrapping', sessionGeneration: 0 };
  private listeners = new Set<() => void>();
  private runtime: AuthRuntime | null = null;
  private session: Session | null = null;
  private identityKey: string | null = null;
  private signupSessionKey: string | null = null;
  private recoveryEventKey: string | null = null;
  private subscription: { unsubscribe(): void } | null = null;
  private revision = 0;
  private run = 0;
  private active = false;
  private foreground = false;
  private suspended = false;
  private operation: Promise<void> | null = null;
  private refresh: Promise<void> | null = null;
  private links: LinkState = INITIAL_LINK_STATE;
  private actionEpoch = 0;
  private callbacks = new Map<string, Promise<string>>();
  readonly getLinkSnapshot = () => this.links;
  readonly accountStart = (userID: string) => {
    const user = this.session?.user;
    const start = user?.id === userID ? Date.parse(user.created_at) : NaN;
    return Number.isFinite(start) && start > 0 ? start : 0;
  };
  readonly emailVerified = () => !!this.session?.user.email_confirmed_at &&
    this.session.user.app_metadata?.provider === 'email';
  readonly getPrivateAccessHeld = () => this.links.pending !== null || this.links.processing;
  private lastSignOut: SignOutResult | null = null;
  readonly getLastSignOutResult = () => this.lastSignOut;
  private logout: Promise<SignOutResult> | null = null;
  private finishLegacyLogout = true;

  private deletion: { userID: string; manualApple: boolean } | null = null;
  private deletionNotice: 'deleted' | 'apple' | null = null;
  readonly getDeletionNotice = () => this.deletion ? 'cleanup' : this.deletionNotice;
  readonly hasAppleIdentity = (account: RequestAccount) => {
    if (!this.ownsDraft(account)) throw new AuthUnavailableError('not_ready');
    const user = this.session?.user;
    return user?.identities?.some(identity => identity.provider === 'apple') ||
      user?.app_metadata?.providers?.includes('apple') === true || user?.app_metadata?.provider === 'apple';
  };
  readonly finishAccountDeletion = (account: RequestAccount, manualApple: boolean) => {
    if (!this.ownsDraft(account) || !this.eraseOwner || !ownerID.test(account.user_id))
      throw new AuthUnavailableError('not_ready');
    this.deletion = { userID: account.user_id, manualApple };
    return this.signOut();
  };

  constructor(private readonly factory: () => AuthRuntime,
    private readonly eraseOwner?: (userID: string) => Promise<void>,
    private readonly reportCleanup?: (stage: string) => void) {}
  readonly getSnapshot = () => this.snapshot;
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private publishLinks(next: LinkState) {
    this.links = Object.freeze(next);
    for (const listener of this.listeners) listener();
  }
  private async savePending(pending: PendingLink | null) {
    if (!this.runtime) throw new AuthUnavailableError('configuration', false);
    const key = this.runtime.config.storageKey + '.pending';
    if (pending) await this.runtime.storage.setItem(key, JSON.stringify(pending));
    else await this.runtime.storage.removeItem(key);
    this.publishLinks({ ...this.links, pending });
  }
  private publish(next: AuthSnapshot) {
    if (JSON.stringify(next) === JSON.stringify(this.snapshot)) return;
    this.snapshot = Object.freeze(next);
    for (const listener of this.listeners) listener();
  }
  private unavailable(reason: 'configuration' | 'storage' | 'bootstrap', retryable = true) {
    this.publish({ status: 'unavailable', reason, retryable, sessionGeneration: this.snapshot.sessionGeneration });
  }
  private adopt(event: AuthChangeEvent, session: Session | null) {
    this.revision++;
    if (this.suspended || !this.active || this.snapshot.status === 'unavailable') return;
    if (!session) {
      const changed = this.identityKey !== null;
      this.session = null; this.identityKey = null; this.recoveryEventKey = null;
      this.publish({ status: 'signed_out', sessionGeneration: this.snapshot.sessionGeneration + (changed ? 1 : 0) });
      return;
    }
    const { key, sid } = sessionIdentity(session);
    const replacement = this.identityKey !== key ||
      (!sid && event === 'SIGNED_IN' && this.session?.access_token !== session.access_token);
    if (event === 'PASSWORD_RECOVERY') this.recoveryEventKey = key;
    else if (this.identityKey !== key) this.recoveryEventKey = null;
    this.deletionNotice = null;
    this.identityKey = key; this.session = session;
    this.publish({ status: 'signed_in', sessionGeneration: this.snapshot.sessionGeneration + (replacement ? 1 : 0),
      user: Object.freeze({ user_id: session.user.id, email: session.user.email ?? null }),
      credentialStatus: (session.expires_at ?? 0) > Date.now() / 1000 ? 'ready' : 'unavailable' });
  }

  /** Safe to restart after provider effect cleanup; one client and listener per controller. */
  readonly start = async () => {
    this.stop(); this.active = true;
    const run = ++this.run;
    const current = () => this.active && run === this.run;
    let stage: 'storage' | 'bootstrap' = 'storage';
    this.publish({ status: 'bootstrapping', sessionGeneration: this.snapshot.sessionGeneration });
    // Keep the serialized storage queue intact if native I/O stalls. Expire this
    // restore's authority, rather than racing later writes/removals past it.
    const deadline = setTimeout(() => {
      if (!current()) return;
      this.subscription?.unsubscribe(); this.subscription = null; this.run++; this.actionEpoch++;
      this.unavailable(stage);
    }, 20000);
    try {
      if (this.suspended) await this.signOut(this.finishLegacyLogout);
      if (!current()) return;
      this.runtime ??= this.factory();
      const auth = this.runtime.client.auth;
      let restoring = true;
      let queued: { event: AuthChangeEvent; session: Session | null } | null = null;
      this.subscription = auth.onAuthStateChange((event, session) => {
        if (!current() || event === 'INITIAL_SESSION') return;
        if (restoring) queued = { event, session };
        else this.adopt(event, session);
      }).data.subscription;
      const marker = await this.runtime.storage.getItem(this.runtime.config.storageKey + '.logout');
      if (!current()) return;
      if (marker?.startsWith('deleted:')) {
        const [, userID, apple, extra] = marker.split(':');
        if (!ownerID.test(userID) || !['0', '1'].includes(apple) || extra !== undefined)
          throw new AuthUnavailableError('storage');
        this.deletion = { userID, manualApple: apple === '1' };
        this.suspended = true;
        await this.signOut();
      } else if (marker === '1' || marker === 'link') {
        this.suspended = true;
        await this.signOut(marker === '1');
      } else if (marker !== null) throw new AuthUnavailableError('storage');
      if (!current()) return;
      this.signupSessionKey = await this.runtime.storage.getItem(this.runtime.config.storageKey + '.signup-session');
      if (!current()) return;
      const rawPending = await this.runtime.storage.getItem(this.runtime.config.storageKey + '.pending');
      if (!current()) return;
      const pending = parsePendingLink(rawPending);
      // Unknown metadata could belong to a recovery session. Preserve credentials
      // and hold access until the user explicitly clears the interrupted flow.
      if (rawPending && !pending) throw new AuthUnavailableError('storage');
      if (!current()) return;
      this.publishLinks({ ...this.links, pending, processing: false });
      stage = 'bootstrap';
      const { data, error } = await auth.getSession();
      if (!current()) return;
      const newer = queued as { event: AuthChangeEvent; session: Session | null } | null;
      if (error && !newer) throw error;
      restoring = false;
      this.adopt(newer?.event ?? 'INITIAL_SESSION', newer ? newer.session : data.session);
      this.setForeground(this.foreground);
    } catch (error) {
      if (!current()) return;
      this.subscription?.unsubscribe(); this.subscription = null; this.run++;
      this.unavailable(error instanceof AuthUnavailableError && error.reason === 'configuration' ? 'configuration' :
        error instanceof AuthUnavailableError && error.reason === 'storage' ? 'storage' : stage,
      !(error instanceof AuthUnavailableError && !error.retryable));
    } finally { clearTimeout(deadline); }
  };
  readonly stop = () => {
    this.active = false; this.run++; this.actionEpoch++;
    this.subscription?.unsubscribe(); this.subscription = null;
    void this.runtime?.client.auth.stopAutoRefresh().catch(() => undefined);
  };
  readonly dispose = this.stop;
  readonly storageFailed = () => {
    if (!this.active || (this.snapshot.status === 'unavailable' && this.snapshot.reason === 'storage')) return;
    this.suspended = true;
    this.session = null;
    this.identityKey = null;
    this.actionEpoch++;
    this.publish({ status: 'unavailable', reason: 'storage', retryable: true,
      sessionGeneration: this.snapshot.sessionGeneration + 1 });
    void this.runtime?.client.auth.stopAutoRefresh().catch(() => undefined);
  };
  readonly retryBootstrap = async () => {
    if (this.snapshot.status === 'unavailable' && this.snapshot.reason === 'bootstrap') {
      await this.start();
    }
  };
  readonly setForeground = (foreground: boolean) => {
    this.foreground = foreground;
    const auth = this.runtime?.client.auth;
    if (!auth || !this.active) return;
    void (foreground && !this.suspended && this.snapshot.status !== 'unavailable' && this.snapshot.status !== 'bootstrapping' ? auth.startAutoRefresh() : auth.stopAutoRefresh()).catch(() => undefined);
  };
  private requireRuntime() {
    if (!this.runtime) throw new AuthUnavailableError('configuration', false);
    if (this.snapshot.status === 'unavailable') throw new AuthUnavailableError(this.snapshot.reason === 'storage' ? 'storage' : 'not_ready');
    if (!this.active || this.suspended || this.snapshot.status === 'bootstrapping' || this.snapshot.status === 'signing_out') throw new AuthUnavailableError('not_ready');
    return this.runtime;
  }
  readonly signIn = (email: string, password: string): Promise<void> => {
    if (this.operation || this.logout) return Promise.reject(new AuthUnavailableError('not_ready'));
    const work = async () => {
      const { client } = this.requireRuntime();
      if (this.session) throw new AuthUnavailableError('not_ready');
      const run = this.run;
      await this.savePending(null);
      if (!this.active || run !== this.run || this.suspended) throw new AuthUnavailableError('not_ready');
      this.callbacks.clear(); this.actionEpoch++; this.lastSignOut = null;
      this.signupSessionKey = null;
      const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      if (!data.session) throw new AuthUnavailableError('not_ready');
      if (this.active && run === this.run && !this.suspended) {
        this.adopt('SIGNED_IN', data.session);
        this.setForeground(this.foreground);
      }
    };
    this.operation = work().finally(() => { this.operation = null; });
    return this.operation;
  };
  private exclusive<T>(work: () => Promise<T>): Promise<T> {
    if (this.operation || this.logout) return Promise.reject(new AuthUnavailableError('not_ready'));
    const result = work().finally(() => {
      if (this.operation === operation) this.operation = null;
    });
    const operation = result.then(() => undefined, () => undefined);
    this.operation = operation;
    return result;
  }
  private newLink(kind: PendingLink['kind'], email: string, webOrigin?: string, name?: string): PendingLink {
    const id = globalThis.crypto.randomUUID();
    return { id, kind, email: email.trim(), ...(name ? { displayName: name } : {}),
      createdAt: Date.now(), lastSentAt: Date.now(), phase: 'requested', redirectUrl: `${callbackBase(webOrigin)}?flow=${id}` };
  }
  /** Only the SDK validates identity tokens. Native credentials never enter snapshots/storage. */
  readonly signInWithApple = (request: () => Promise<{ token: string; nonce: string; displayName?: string }>) => this.exclusive(async () => {
    const runtime = this.requireRuntime();
    if (this.session || this.links.pending) throw new AuthUnavailableError('not_ready');
    const run = this.run; const epoch = ++this.actionEpoch;
    const credentials = await request();
    const current = () => this.active && run === this.run && epoch === this.actionEpoch && !this.suspended;
    if (!current()) throw new AuthUnavailableError('not_ready');
    this.callbacks.clear(); this.lastSignOut = null;
    const startedAt = Date.now();
    this.publishLinks({ ...this.links, processing: true });
    try {
      const { data, error } = await runtime.client.auth.signInWithIdToken({ provider: 'apple', token: credentials.token, nonce: credentials.nonce });
      if (!current()) throw new AuthUnavailableError('not_ready');
      if (error) throw error;
      if (!data.session) throw new AuthUnavailableError('not_ready');
      if (createdDuringSignIn(data.session, startedAt)) await this.recordSignupSession(data.session);
      if (!current()) throw new AuthUnavailableError('not_ready');
      this.adopt('SIGNED_IN', data.session);
      if (credentials.displayName) await this.recordName({ ...this.newLink('signup', ''), displayName: credentials.displayName.slice(0, 320) }, data.session.user.id);
    } finally {
      this.publishLinks({ ...this.links, processing: false });
    }
  });
  /** Release the action lock before opening the browser so callbacks can exchange. */
  readonly beginOAuth = (provider: SocialProvider, webOrigin?: string) => this.exclusive(async () => {
    const runtime = this.requireRuntime();
    if (this.session || this.links.pending) throw new AuthUnavailableError('not_ready');
    const run = this.run; const epoch = ++this.actionEpoch;
    const pending = { ...this.newLink('oauth', '', webOrigin), provider };
    this.callbacks.clear(); this.lastSignOut = null;
    await this.savePending(pending);
    // Failed attempts remain gated until cancellation removes the SDK verifier.
    if (!this.active || run !== this.run || epoch !== this.actionEpoch || this.suspended) throw new AuthUnavailableError('not_ready');
    const { data, error } = await runtime.client.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: pending.redirectUrl,
        skipBrowserRedirect: true,
        ...(provider === 'google' ? { queryParams: { prompt: 'select_account' } } : {}),
      },
    });
    if (!this.active || run !== this.run || epoch !== this.actionEpoch || this.suspended) throw new AuthUnavailableError('not_ready');
    if (error) throw error;
    const target = new URL(data.url ?? '');
    if (target.origin !== runtime.config.url || target.pathname !== '/auth/v1/authorize' || target.username || target.password || target.hash ||
      target.searchParams.get('provider') !== provider || target.searchParams.get('redirect_to') !== pending.redirectUrl ||
      target.searchParams.get('code_challenge_method') !== 's256' || !target.searchParams.get('code_challenge')) throw new AuthUnavailableError('configuration', false);
    return { url: target.toString(), redirectUrl: pending.redirectUrl, flowId: pending.id };
  });
  readonly signUp = (email: string, password: string, name: string, webOrigin?: string) => this.exclusive(async () => {
    const runtime = this.requireRuntime();
    if (this.session || this.links.pending) throw new AuthUnavailableError('not_ready');
    const pending = this.newLink('signup', email, webOrigin, name.slice(0, 320));
    await this.savePending(pending);
    const epoch = ++this.actionEpoch;
    const { data, error } = await runtime.client.auth.signUp({ email: email.trim(), password,
      options: { emailRedirectTo: signupRedirect(pending.redirectUrl) } });
    if (epoch !== this.actionEpoch || this.suspended) throw new AuthUnavailableError('not_ready');
    if (error) {
      await this.savePending(null);
      if (error.code === 'user_already_exists' || error.code === 'email_exists') return;
      throw error;
    }
    if (data.session) {
      await this.recordSignupSession(data.session);
      await this.recordName(pending, data.session.user.id);
      await this.savePending(null);
      this.adopt('SIGNED_IN', data.session);
    }
    // A user without a session is only awaiting confirmation, never authenticated.
  });
  private async recordSignupSession(session: Session) {
    const { key, sid } = sessionIdentity(session);
    this.signupSessionKey = key;
    if (sid && this.runtime) {
      await this.runtime.storage.setItem(this.runtime.config.storageKey + '.signup-session', key).catch(() => undefined);
    }
  }

  readonly isSignupSession = (account: RequestAccount) =>
    this.ownsDraft(account) && this.signupSessionKey !== null && this.identityKey === this.signupSessionKey;

  private async recordName(pending: PendingLink, userId: string) {
    const runtime = this.runtime;
    if (!pending.displayName?.trim() || !runtime || !/^[a-zA-Z0-9_-]{1,64}$/.test(userId)) return;
    try {
      await runtime.storage.setItem(this.signupNameKey(runtime, userId), JSON.stringify({
        id: pending.id, name: pending.displayName, userId, createdAt: Date.now(),
      }));
    } catch {
      // A name suggestion is optional. A failed write cannot turn verified auth into a failure.
    }
  }

  private signupNameKey(runtime: AuthRuntime, userId: string) {
    return `${runtime.config.storageKey}.signup-name.${userId}`;
  }

  private ownsDraft(account: RequestAccount) {
    return this.active && this.snapshot.status === 'signed_in' && !this.getPrivateAccessHeld() &&
      this.snapshot.user.user_id === account.user_id && this.snapshot.sessionGeneration === account.sessionGeneration;
  }

  readonly readSignupName = async (account: RequestAccount): Promise<SignupNameDraft | null> => {
    const runtime = this.runtime;
    if (!runtime || !this.ownsDraft(account) || !/^[a-zA-Z0-9_-]{1,64}$/.test(account.user_id)) return null;
    const raw = await runtime.storage.getItem(this.signupNameKey(runtime, account.user_id));
    if (!raw || !this.ownsDraft(account)) return null;
    try {
      const value = JSON.parse(raw);
      const now = Date.now();
      if (value?.userId !== account.user_id || typeof value.id !== 'string' ||
        typeof value.name !== 'string' || !value.name.trim() || value.name.length > 320 ||
        typeof value.createdAt !== 'number' || !Number.isFinite(value.createdAt) ||
        value.createdAt > now || now - value.createdAt >= 24 * 60 * 60 * 1000) return null;
      return { id: value.id, displayName: value.name };
    } catch {
      return null;
    }
  };

  readonly clearSignupName = async (account: RequestAccount, draftId: string): Promise<void> => {
    const draft = await this.readSignupName(account);
    if (this.runtime && draft?.id === draftId && this.ownsDraft(account)) {
      await this.runtime.storage.removeItem(this.signupNameKey(this.runtime, account.user_id));
    }
  };

  readonly requestConfirmation = (email: string, webOrigin?: string) => this.exclusive(async () => {
    const { client } = this.requireRuntime();
    if (this.session) throw new AuthUnavailableError('not_ready');
    const pending = this.newLink('signup', email, webOrigin);
    await this.savePending(pending);
    const epoch = ++this.actionEpoch;
    const { error } = await client.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: signupRedirect(pending.redirectUrl) } });
    if (epoch !== this.actionEpoch || this.suspended) throw new AuthUnavailableError('not_ready');
    if (error) throw error;
  });
  readonly requestRecovery = (email: string, webOrigin?: string) => this.exclusive(async () => {
    const runtime = this.requireRuntime();
    if (this.session) throw new AuthUnavailableError('not_ready');
    const pending = this.newLink('recovery', email, webOrigin);
    await this.savePending(pending);
    const epoch = ++this.actionEpoch;
    const { error } = await runtime.client.auth.resetPasswordForEmail(email.trim(), { redirectTo: pending.redirectUrl });
    if (epoch !== this.actionEpoch || this.suspended) throw new AuthUnavailableError('not_ready');
    if (error) { await this.savePending(null); throw error; }
  });
  readonly resendConfirmation = () => this.exclusive(async () => {
    const { client } = this.requireRuntime();
    const pending = this.links.pending;
    if (!pending || pending.kind !== 'signup' || pending.phase !== 'requested' || Date.now() - pending.createdAt > 3600000) throw new AuthUnavailableError('not_ready');
    if (Date.now() - pending.lastSentAt < 60000) throw { code: 'over_email_send_rate_limit' };
    // Persist cooldown even if the server rate-limits or the request goes offline.
    await this.savePending({ ...pending, lastSentAt: Date.now() });
    const { error } = await client.auth.resend({ type: 'signup', email: pending.email, options: { emailRedirectTo: signupRedirect(pending.redirectUrl) } });
    if (error) throw error;
  });
  readonly cancelLink = async () => {
    if (!this.runtime && !this.links.pending) return;
    if (this.operation) throw new AuthUnavailableError('not_ready');
    if (this.links.pending) await this.signOut(false);
    else { await this.savePending(null); this.actionEpoch++; this.callbacks.clear(); }
  };
  readonly handleCallback = (url: string): Promise<string> => {
    const key = callbackKey(url);
    const existing = this.callbacks.get(key);
    if (existing) return existing;
    const result = this.exclusive(async () => {
      const runtime = this.requireRuntime();
      const pending = this.links.pending;
      const code = validateCallback(url, pending);
      if (!pending || this.session) throw new Error('Finish or cancel the current account flow before opening this link.');
      const epoch = this.actionEpoch;
      await this.savePending({ ...pending, phase: 'consuming' });
      this.publishLinks({ ...this.links, processing: true });
      try {
        const { data, error } = await runtime.client.auth.exchangeCodeForSession(code);
        if (epoch !== this.actionEpoch || this.suspended) throw new AuthUnavailableError('not_ready');
        if (error || !data.session) throw new Error('This link is expired or cannot be used here. Request a new link on this device.');
        if ((pending.kind === 'recovery') !== (this.recoveryEventKey !== null && this.recoveryEventKey === this.identityKey)) throw new Error('This link does not match the requested account action.');
        this.adopt('SIGNED_IN', data.session);
        if (pending.kind === 'recovery') {
          await this.savePending({ ...pending, phase: 'recovery', sessionKey: this.identityKey ?? undefined });
          return '/(auth)/reset-password';
        }
        if ((pending.kind === 'signup' && pending.displayName) ||
          (pending.kind === 'oauth' && createdDuringSignIn(data.session, pending.createdAt))) {
          await this.recordSignupSession(data.session);
        }
        await this.recordName(pending, data.session.user.id);
        await this.savePending(null);
        return '/(tabs)';
      } finally { this.publishLinks({ ...this.links, processing: false }); }
    });
    this.callbacks.set(key, result);
    if (this.callbacks.size > 8) this.callbacks.delete(this.callbacks.keys().next().value!);
    return result;
  };
  readonly canResetPassword = () => this.snapshot.status === 'signed_in' &&
    this.links.pending?.kind === 'recovery' && this.links.pending.phase === 'recovery' &&
    this.links.pending.sessionKey === this.identityKey && Date.now() - this.links.pending.createdAt < 3600000;
  readonly needsLegalReview = () => {
    const user = this.session?.user;
    if (!user || Date.parse(user.created_at) < REVIEW_ROLLOUT) return false;
    const receipt = user.user_metadata?.hoosh_legal;
    return receipt?.terms !== DOCUMENT_VERSION || receipt?.privacy !== DOCUMENT_VERSION ||
      !Number.isFinite(Date.parse(receipt?.accepted_at));
  };

  readonly acceptLegalReview = (owner: string, generation: number) => this.exclusive(async () => {
    const { client } = this.requireRuntime();
    const current = () => this.snapshot.status === 'signed_in' && this.snapshot.sessionGeneration === generation &&
      this.session?.user.id === owner && !this.suspended && !this.getPrivateAccessHeld();
    if (!current() || !this.needsLegalReview()) throw new AuthUnavailableError('not_ready');
    const receipt = { terms: DOCUMENT_VERSION, privacy: DOCUMENT_VERSION, accepted_at: new Date().toISOString() };
    const { data, error } = await client.auth.updateUser({ data: { hoosh_legal: receipt } });
    if (error) throw error;
    const saved = data.user?.user_metadata?.hoosh_legal;
    if (!current() || data.user?.id !== owner || saved?.accepted_at !== receipt.accepted_at ||
        saved.terms !== receipt.terms || saved.privacy !== receipt.privacy || !this.session) {
      throw new AuthUnavailableError('not_ready');
    }
    this.session = { ...this.session, user: data.user };
    for (const listener of this.listeners) listener();
  });

  readonly updatePassword = (password: string) => this.exclusive(async () => {
    const { client } = this.requireRuntime();
    if (!this.canResetPassword()) throw new AuthUnavailableError('not_ready');
    const epoch = this.actionEpoch;
    const { error } = await client.auth.updateUser({ password });
    if (epoch !== this.actionEpoch || this.suspended || !this.canResetPassword()) throw new AuthUnavailableError('not_ready');
    if (error) throw error;
    // Keep recovery gate closed until the user explicitly signs out and logs in.
  });
  readonly getAccessToken = async (): Promise<string | null> => {
    if (this.snapshot.status === 'signed_out') return null;
    this.requireRuntime();
    if (!this.active || this.snapshot.status !== 'signed_in' || !this.session || this.getPrivateAccessHeld()) throw new AuthUnavailableError('not_ready');
    const generation = this.snapshot.sessionGeneration;
    const run = this.run;
    if ((this.session.expires_at ?? 0) <= Date.now() / 1000 + 30) await this.revalidateSession();
    if (!this.active || run !== this.run || generation !== this.snapshot.sessionGeneration ||
      this.getSnapshot().status !== 'signed_in' || !this.session || this.getPrivateAccessHeld()) {
      throw new AuthUnavailableError('not_ready');
    }
    if (this.snapshot.credentialStatus !== 'ready') throw new AuthUnavailableError('refresh');
    return this.session.access_token;
  };
  readonly revalidateSession = (): Promise<void> => {
    if (this.refresh) return this.refresh;
    const work = async () => {
      const { client } = this.requireRuntime();
      if (this.snapshot.status !== 'signed_in') throw new AuthUnavailableError('not_ready');
      const generation = this.snapshot.sessionGeneration;
      const run = this.run;
      this.publish({ ...this.snapshot, credentialStatus: 'refreshing' });
      try {
        const { data, error } = await client.auth.refreshSession();
        if (generation !== this.snapshot.sessionGeneration || run !== this.run || this.suspended || !this.active) throw new AuthUnavailableError('not_ready');
        if (error) throw error;
        if (!data.session) throw new AuthUnavailableError('refresh');
        this.adopt('TOKEN_REFRESHED', data.session);
      } catch (error) {
        // SDK clears known-invalid refresh sessions via SIGNED_OUT. Transient
        // refresh errors retain known identity, without promising a credential.
        if (generation === this.snapshot.sessionGeneration && run === this.run && this.snapshot.status === 'signed_in') {
          this.publish({ ...this.snapshot, credentialStatus: 'unavailable' });
        }
        throw error instanceof AuthUnavailableError ? error : new AuthUnavailableError('refresh');
      }
    };
    this.refresh = work().finally(() => { this.refresh = null; });
    return this.refresh;
  };
  readonly signOut = (clearLegacy = true): Promise<SignOutResult> => {
    if (this.logout) return this.logout;
    if (!this.runtime) return Promise.reject(new AuthUnavailableError('configuration', false));
    const runtime = this.runtime;
    this.finishLegacyLogout = clearLegacy;
    const wasSignedOut = this.snapshot.status === 'signed_out';
    this.actionEpoch++; this.callbacks.clear();
    this.suspended = true; this.session = null; this.identityKey = null; this.signupSessionKey = null;
    this.publish({ status: 'signing_out', sessionGeneration: this.snapshot.sessionGeneration + 1 });
    const deadline = setTimeout(() => { if (this.logout) this.unavailable('storage'); }, 20000);
    const work = async (): Promise<SignOutResult> => {
      try {
        const deletion = this.deletion;
        // This marker authorizes local cleanup only. Recovery never repeats DELETE.
        const marker = deletion ? `deleted:${deletion.userID}:${deletion.manualApple ? 1 : 0}` : clearLegacy ? '1' : 'link';
        if (deletion) this.reportCleanup?.('marker');
        await runtime.storage.setItem(runtime.config.storageKey + '.logout', marker);
        await runtime.client.auth.stopAutoRefresh();
        // Finish an already-started sign-in before erasing its SDK result.
        await this.operation?.catch(() => undefined);
        if (deletion) this.reportCleanup?.('session');
        const { error } = await runtime.client.auth.signOut({ scope: 'local' });
        // The pinned SDK removes local credentials even on revocation failure.
        // Verify the adapter and public SDK state; never claim erasure on failure.
        // Screen Time can still report monitors briefly after iOS stops them.
        // Retry only idempotent local work, keeping the recovery marker until verified.
        const clearDevice = async () => {
          if (await runtime.storage.getItem(runtime.config.storageKey) !== null) throw new AuthUnavailableError('storage');
          if (deletion) this.reportCleanup?.('verify');
          const check = await runtime.client.auth.getSession();
          if (check.error || check.data.session) throw new AuthUnavailableError('storage');
          await this.savePending(null);
          const clearSignup = runtime.storage.removeItem(runtime.config.storageKey + '.signup-session');
          await (deletion ? clearSignup : clearSignup.catch(() => undefined));
          if (deletion) this.reportCleanup?.('legacy');
          if (clearLegacy) await runtime.clearLegacySession?.();
          if (deletion) {
            if (!this.eraseOwner) throw new AuthUnavailableError('storage');
            await runtime.storage.removeItem(this.signupNameKey(runtime, deletion.userID));
            if (deletion) this.reportCleanup?.('owner');
            await this.eraseOwner(deletion.userID);
          }
          // This unversioned draft predates account-scoped expiration metadata.
          await runtime.storage.removeItem(runtime.config.storageKey + '.signup-name');
          if (deletion) this.reportCleanup?.('finalize');
          await runtime.storage.removeItem(runtime.config.storageKey + '.logout');
        };
        const delays = deletion ? [250, 750, 1500] : [];
        for (let attempt = 0; ; attempt++) {
          try {
            await clearDevice();
            break;
          } catch (failure) {
            if (attempt >= delays.length) throw failure;
            await new Promise(resolve => setTimeout(resolve, delays[attempt]));
          }
        }
        this.publishLinks(INITIAL_LINK_STATE);
        this.suspended = false;
        this.deletionNotice = deletion ? (deletion.manualApple ? 'apple' : 'deleted') : null;
        if (deletion) this.reportCleanup?.('complete');
        this.deletion = null;
        this.lastSignOut = Object.freeze({ localSessionCleared: true, remoteRevocation: wasSignedOut ? 'not_needed' : error ? 'unconfirmed' : 'confirmed' });
        this.publish({ status: 'signed_out', sessionGeneration: this.snapshot.sessionGeneration });
        return this.lastSignOut;
      } catch {
        this.unavailable('storage');
        throw new AuthUnavailableError('storage');
      }
    };
    this.logout = work().finally(() => { clearTimeout(deadline); this.logout = null; });
    return this.logout;
  };
}


// Keep the app's exact callback and PKCE verifier for the final handoff.
// Enable only after the HTTPS endpoint and Supabase allow-list are live.
export function signupRedirect(callback: string, enabled = process.env.EXPO_PUBLIC_HOOSH_VERIFICATION_PAGE === 'true') {
  if (!enabled || !callback.startsWith('disconnect-dev://auth/callback?')) return callback;
  return callback.replace('disconnect-dev://auth/callback?', 'https://hoosh-api-staging.onrender.com/auth/verified?');
}
