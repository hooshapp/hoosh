package expo.modules.hooshusage

import android.accounts.Account
import android.accounts.AccountManager
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.AuthorizationResult
import com.google.android.gms.auth.api.identity.ClearTokenRequest
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.Scope
import com.google.android.gms.tasks.Tasks
import expo.modules.kotlin.Promise
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

internal class DirectGoogleConnections(private val context: Context, private val leases: InterventionLeases) {
  private data class Key(val owner: String, val bridge: String, val source: GoogleSource)
  private data class Consent(val key: Key, val token: String, val promise: Promise, val account: String? = null)
  private data class Connection(val account: String, val checkedAt: Long = 0,
    val status: String = "unavailable", val data: DirectGoogleData? = null, val loading: Boolean = false)

  private val lock = Any()
  private val connections = mutableMapOf<Key, Connection>()
  private val worker = Executors.newFixedThreadPool(2)
  private val main = Handler(Looper.getMainLooper())
  private var consent: Consent? = null

  fun settings(activity: Activity?, owner: String, token: String, sourceName: String, action: String, account: String?, promise: Promise) {
    try {
      val source = GoogleSource.entries.singleOrNull { it.name.lowercase() == sourceName } ?: error("Unknown source")
      val key = Key(owner, leases.bridgeFor(owner, token), source)
      when (action) {
        "status" -> {
          refresh(key)
          promise.resolve(result(synchronized(lock) { connections[key]?.status } ?: "off"))
        }
        "disconnect" -> {
          synchronized(lock) { connections.remove(key) }
          if (consent?.key == key) cancelConsent()
          promise.resolve(result("off"))
        }
        "restore" -> {
          require(!account.isNullOrBlank() && account.length <= 320 && account.none(Char::isISOControl))
          synchronized(lock) {
            if (connections[key]?.account != account) connections[key] = Connection(account)
          }
          refresh(key)
          promise.resolve(result(synchronized(lock) { connections[key]?.status } ?: "unavailable"))
        }
        "connect" -> {
          if (activity == null || consent != null) { promise.resolve(result("unavailable")); return }
          consent = Consent(key, token, promise)
          val picker = AccountManager.newChooseAccountIntent(null, null, arrayOf("com.google"), null, null, null, null)
          activity.startActivityForResult(picker, ACCOUNT_REQUEST)
        }
        else -> error("Unknown action")
      }
    } catch (_: Exception) {
      if (consent?.promise == promise) consent = null
      promise.resolve(result("unavailable"))
    }
  }

  fun handleActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != ACCOUNT_REQUEST && requestCode != SCOPE_REQUEST) return
    val pending = consent ?: return
    if (resultCode != Activity.RESULT_OK || data == null || !valid(pending)) { cancelConsent(); return }
    try {
      if (requestCode == SCOPE_REQUEST) {
        if (pending.account == null) { cancelConsent(); return }
        finishConsent(pending, Identity.getAuthorizationClient(activity).getAuthorizationResultFromIntent(data))
        return
      }
      val account = data.getStringExtra(AccountManager.KEY_ACCOUNT_NAME)
      val kind = data.getStringExtra(AccountManager.KEY_ACCOUNT_TYPE)
      if (pending.account != null || account.isNullOrBlank() || account.length > 320 || account.any(Char::isISOControl) || kind != "com.google") {
        cancelConsent(); return
      }
      val selected = pending.copy(account = account)
      consent = selected
      Identity.getAuthorizationClient(activity).authorize(request(account, selected.key.source))
        .addOnSuccessListener { authorization ->
          if (consent !== selected) return@addOnSuccessListener
          if (!valid(selected)) { cancelConsent(); return@addOnSuccessListener }
          val resolution = authorization.pendingIntent
          if (resolution == null) finishConsent(selected, authorization)
          else try {
            activity.startIntentSenderForResult(resolution.intentSender, SCOPE_REQUEST, null, 0, 0, 0)
          } catch (_: Exception) { cancelConsent("unavailable") }
        }
        .addOnFailureListener { if (consent === selected) cancelConsent("unavailable") }
    } catch (_: Exception) { cancelConsent("unavailable") }
  }

  private fun finishConsent(pending: Consent, authorization: AuthorizationResult) {
    val account = pending.account ?: return cancelConsent()
    val access = authorization.tokenFor(pending.key.source) ?: return cancelConsent("unavailable")
    worker.execute {
      val data = if (valid(pending)) runCatching { GoogleProviderReader(access).read(pending.key.source) }.getOrNull() else null
      main.post {
        if (consent !== pending) return@post
        if (data == null || !valid(pending)) { cancelConsent("unavailable"); return@post }
        synchronized(lock) { connections[pending.key] = Connection(account, SystemClock.elapsedRealtime(), "connected", data) }
        consent = null
        pending.promise.resolve(result("connected") + ("account" to account))
      }
    }
  }

  /** Only the current verified bridge can receive direct events or tasks. */
  fun context(owner: String): DirectGoogleData {
    val bridge = leases.shieldBridge(owner) ?: return DirectGoogleData()
    val calendar = cached(Key(owner, bridge, GoogleSource.CALENDAR))
    val tasks = cached(Key(owner, bridge, GoogleSource.TASKS))
    return (calendar ?: DirectGoogleData()).copy(dated = tasks?.dated.orEmpty(), tasks = tasks?.tasks.orEmpty())
  }

  private fun cached(key: Key): DirectGoogleData? {
    refresh(key)
    return synchronized(lock) {
      connections[key]?.takeIf { SystemClock.elapsedRealtime() - it.checkedAt < 120_000 }?.data
    }
  }

  private fun refresh(key: Key) {
    val pending = synchronized(lock) {
      val saved = connections[key] ?: return
      if (saved.loading || (saved.checkedAt != 0L && SystemClock.elapsedRealtime() - saved.checkedAt < 45_000)) return
      saved.copy(loading = true).also { connections[key] = it }
    }
    worker.execute {
      val answer = runCatching { read(key.source, pending.account) }.getOrElse { "unavailable" to null }
      synchronized(lock) {
        if (connections[key] === pending) connections[key] = Connection(pending.account, SystemClock.elapsedRealtime(), answer.first, answer.second)
      }
    }
  }

  private fun read(source: GoogleSource, account: String): Pair<String, DirectGoogleData?> {
    val client = Identity.getAuthorizationClient(context)
    repeat(2) { attempt ->
      val authorization = Tasks.await(client.authorize(request(account, source)), 10, TimeUnit.SECONDS)
      if (authorization.hasResolution()) return "permission" to null
      val access = authorization.tokenFor(source) ?: return "permission" to null
      try {
        return "connected" to GoogleProviderReader(access).read(source)
      } catch (error: GoogleTokenExpired) {
        if (attempt > 0) return "permission" to null
        Tasks.await(client.clearToken(ClearTokenRequest.builder().setToken(access).build()), 5, TimeUnit.SECONDS)
      }
    }
    return "unavailable" to null
  }

  fun clearOwner(owner: String) {
    synchronized(lock) { connections.keys.removeAll { it.owner == owner } }
    main.post { if (consent?.key?.owner == owner) cancelConsent() }
  }

  fun clearBridge(bridge: String) {
    synchronized(lock) { connections.keys.removeAll { it.bridge == bridge } }
    main.post { if (consent?.key?.bridge == bridge) cancelConsent() }
  }

  private fun cancelConsent(status: String = "off") {
    val current = consent ?: return
    consent = null
    current.promise.resolve(result(status))
  }
  private fun valid(value: Consent) = runCatching { leases.bridgeFor(value.key.owner, value.token) == value.key.bridge }.getOrDefault(false)
  private fun result(status: String) = mapOf("status" to status)
  private fun request(account: String, source: GoogleSource) = AuthorizationRequest.builder()
    .setAccount(Account(account, "com.google")).setRequestedScopes(listOf(Scope(source.scope)))
    .setOptOutIncludingGrantedScopes(true).build()
  private fun AuthorizationResult.tokenFor(source: GoogleSource): String? =
    accessToken?.takeIf { it.isNotBlank() && grantedScopes.contains(source.scope) }

  private companion object {
    const val ACCOUNT_REQUEST = 0x4834
    const val SCOPE_REQUEST = 0x4835
  }
}
