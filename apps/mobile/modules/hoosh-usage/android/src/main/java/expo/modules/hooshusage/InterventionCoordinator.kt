package expo.modules.hooshusage

import android.app.Activity
import expo.modules.kotlin.Promise

/** Explicit QA coordinator; production ProtectionService is not implicitly expanded. */
interface InterventionCoordinator {
  fun open(owner: String, promise: Promise)
  fun release(owner: String, token: String, promise: Promise)
  fun cancelReview()
  fun close()
  fun setShieldContext(owner: String, name: String, activity: String, promise: Promise)
  fun cacheGeneratedNudges(owner: String, token: String, activity: String, tone: String, messages: List<String>, fetchedAt: Long, promise: Promise)
  fun dinoHealthWarning(owner: String, warningAt: Long, low: Boolean, promise: Promise)
  fun protectionRead(owner: String, promise: Promise)
  fun status(owner: String, promise: Promise)
  fun reviewAccess(activity: Activity, promise: Promise)
  fun install(owner: String, token: String, expected: Int, revision: Int, selectionRevision: Int, windows: List<Map<String, Any>>, policy: Map<String, Any>, promise: Promise)
  fun scheduleRead(owner: String, promise: Promise)
  fun schedulePreview(spec: Map<String, Any>, promise: Promise)
  fun scheduleApply(owner: String, token: String, expected: Int, revision: Int, selectionRevision: Int, spec: Map<String, Any>, promise: Promise)
  fun questRead(owner: String, questId: String, promise: Promise)
  fun questApply(owner: String, token: String, expected: Int, spec: Map<String, Any?>, promise: Promise)
  fun questCancel(owner: String, token: String, expected: Int, questId: String, reason: String, promise: Promise)
  fun claimOwner(owner: String, token: String, stopPrevious: Boolean, promise: Promise)
  fun selectionRead(owner: String, promise: Promise)
  fun cancel(owner: String, token: String, expected: Int, reason: String?, promise: Promise)
  fun drain(owner: String, token: String, limit: Int, promise: Promise)
  fun acknowledge(owner: String, token: String, ids: List<String>, promise: Promise)
  fun historyStop(owner: String, token: String, promise: Promise)
  fun historyRead(owner: String, promise: Promise)
  fun historyStart(activity: Activity, owner: String, token: String, promise: Promise)
  fun rewardsRead(owner: String, promise: Promise)
  fun rewardsAck(owner: String, token: String, installation: String, sequence: Long, promise: Promise)
  fun endOwner(owner: String, erase: Boolean, promise: Promise)
}
