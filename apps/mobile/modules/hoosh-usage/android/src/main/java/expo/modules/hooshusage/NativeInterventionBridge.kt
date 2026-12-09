package expo.modules.hooshusage

import android.app.Activity
import expo.modules.kotlin.Promise

/** One React module lifetime; closing it drops its handles, never installed native policy/events. */
class NativeInterventionBridge(private val runtime: InterventionRuntime) : InterventionCoordinator {
  private val bridge = runtime.leases.bridge()
  override fun open(owner: String, promise: Promise) = runtime.open(bridge, owner, promise)
  override fun release(owner: String, token: String, promise: Promise) { runtime.leases.release(owner, token); promise.resolve() }
  override fun cancelReview() = runtime.cancelReview(bridge)
  override fun close() {
    runtime.leases.close(bridge)
    runtime.googleCalendar.clearBridge(bridge)
    runtime.directGoogle.clearBridge(bridge)
    runtime.cancelReview(bridge)
    runtime.notifyService()
  }
  override fun setShieldContext(owner: String, name: String, activity: String, promise: Promise) =
    runtime.setShieldContext(bridge, owner, name, activity, promise)
  override fun cacheGeneratedNudges(owner: String, token: String, activity: String, tone: String, messages: List<String>, fetchedAt: Long, promise: Promise) =
    runtime.cacheGeneratedNudges(bridge, owner, token, activity, tone, messages, fetchedAt, promise)
  override fun dinoHealthWarning(owner: String, warningAt: Long, low: Boolean, promise: Promise) =
    runtime.dinoHealthWarning(bridge, owner, warningAt, low, promise)
  override fun protectionRead(owner: String, promise: Promise) = runtime.protectionRead(owner, promise)
  override fun status(owner: String, promise: Promise) = runtime.status(owner, promise)
  override fun reviewAccess(activity: Activity, promise: Promise) = runtime.reviewAccess(bridge, activity, promise)
  override fun install(owner: String, token: String, expected: Int, revision: Int, selectionRevision: Int, windows: List<Map<String, Any>>, policy: Map<String, Any>, promise: Promise) = runtime.install(owner, token, expected, revision, selectionRevision, windows, policy, promise)
  override fun scheduleRead(owner: String, promise: Promise) = runtime.scheduleRead(owner, promise)
  override fun schedulePreview(spec: Map<String, Any>, promise: Promise) = runtime.schedulePreview(spec, promise)
  override fun scheduleApply(owner: String, token: String, expected: Int, revision: Int, selectionRevision: Int, spec: Map<String, Any>, promise: Promise) = runtime.scheduleApply(owner, token, expected, revision, selectionRevision, spec, promise)
  override fun questRead(owner: String, questId: String, promise: Promise) = runtime.questRead(owner, questId, promise)
  override fun questApply(owner: String, token: String, expected: Int, spec: Map<String, Any?>, promise: Promise) = runtime.questApply(owner, token, expected, spec, promise)
  override fun questCancel(owner: String, token: String, expected: Int, questId: String, reason: String, promise: Promise) = runtime.questCancel(owner, token, expected, questId, reason, promise)
  override fun claimOwner(owner: String, token: String, stopPrevious: Boolean, promise: Promise) = runtime.claimOwner(owner, token, stopPrevious, promise)
  override fun selectionRead(owner: String, promise: Promise) = runtime.selectionRead(owner, promise)
  override fun cancel(owner: String, token: String, expected: Int, reason: String?, promise: Promise) = runtime.cancel(owner, token, expected, reason, promise)
  override fun drain(owner: String, token: String, limit: Int, promise: Promise) = runtime.drain(owner, token, limit, promise)
  override fun acknowledge(owner: String, token: String, ids: List<String>, promise: Promise) = runtime.acknowledge(owner, token, ids, promise)
  override fun historyStop(owner: String, token: String, promise: Promise) = runtime.historyStop(owner, token, promise)
  override fun historyRead(owner: String, promise: Promise) = runtime.historyRead(owner, promise)
  override fun historyStart(activity: Activity, owner: String, token: String, promise: Promise) = runtime.historyStart(bridge, activity, owner, token, promise)
  override fun rewardsRead(owner: String, promise: Promise) = runtime.rewardsRead(owner, promise)
  override fun rewardsAck(owner: String, token: String, installation: String, sequence: Long, promise: Promise) = runtime.rewardsAck(owner, token, installation, sequence, promise)
  override fun endOwner(owner: String, erase: Boolean, promise: Promise) = runtime.endOwner(owner, erase, promise)
}
