package expo.modules.hooshusage

import java.util.UUID

private const val NUDGE_COPY_LIFETIME_MS = 24 * 60 * 60 * 1000L
internal val nudgeTones = setOf("Supportive", "Direct", "Playful", "Intense")

/** Lifetime handles fence stale bridge writes; handles/storage owner keys are not authentication. */
class InterventionLeases {
  private data class Lease(val bridge: String, val owner: String)
  data class ShieldCopy(val name: String, val activity: String)
  private data class CopyLease(val scope: Lease, val copy: ShieldCopy)
  private data class DinoHealth(val scope: Lease, val warningAt: Long, val low: Boolean)
  private data class NudgeCheckpoint(val sessionId: String, val quarter: Int)
  private data class GeneratedNudges(
    val scope: Lease,
    val messages: List<String>,
    val fetchedAt: Long,
    val shown: LinkedHashMap<NudgeCheckpoint, String> = linkedMapOf(),
  )
  private data class Handoff(val scope: Lease, val encounter: String, val title: String, var startedAt: Long? = null)
  private var handoff: Handoff? = null

  @Synchronized fun offerQuest(owner: String, encounter: String, title: String) {
    val scope = shieldCopy?.scope?.takeIf { it.owner == owner } ?: return
    handoff = Handoff(scope, encounter, title)
  }

  @Synchronized fun pendingQuest(owner: String): Map<String, Any>? {
    val value = handoff?.takeIf { it.scope.owner == owner && it.scope == shieldCopy?.scope } ?: return null
    return buildMap {
      put("id", value.encounter)
      put("encounter", value.encounter)
      put("title", value.title)
      value.startedAt?.let { put("startedAt", it) }
    }
  }

  @Synchronized fun startQuest(owner: String, encounter: String): Long {
    val value = requireNotNull(handoff?.takeIf { it.scope.owner == owner && it.scope == shieldCopy?.scope && it.encounter == encounter })
    return value.startedAt ?: System.currentTimeMillis().also { value.startedAt = it }
  }

  @Synchronized fun ackQuest(owner: String, encounter: String) {
    if (handoff?.scope?.owner == owner && handoff?.encounter == encounter) handoff = null
  }

  private var shieldCopy: CopyLease? = null
  private var dinoHealth: DinoHealth? = null
  private val generatedNudges = mutableMapOf<Pair<String, String>, GeneratedNudges>()
  private val bridges = mutableSetOf<String>()
  private val leases = mutableMapOf<String, Lease>()
  private val erasing = mutableSetOf<String>()
  @Synchronized fun bridge(): String = UUID.randomUUID().toString().also { bridges.add(it) }
  @Synchronized fun isOpen(bridge: String): Boolean = bridge in bridges
  @Synchronized fun open(bridge: String, owner: String): String {
    InterventionValidation.owner(owner)
    InterventionValidation.require(bridge in bridges && owner !in erasing, "ERR_INTERVENTION_LEASE_EXPIRED")
    InterventionValidation.require(leases.size < 8, "ERR_INTERVENTION_BUSY")
    return UUID.randomUUID().toString().also { leases[it] = Lease(bridge, owner) }
  }
  @Synchronized fun check(owner: String, token: String) {
    InterventionValidation.owner(owner)
    InterventionValidation.require(leases[token]?.let { it.owner == owner && it.bridge in bridges } == true, "ERR_INTERVENTION_LEASE_EXPIRED")
  }
  @Synchronized internal fun bridgeFor(owner: String, token: String): String {
    check(owner, token)
    return leases.getValue(token).bridge
  }
  @Synchronized fun release(owner: String, token: String) { if (leases[token]?.owner == owner) leases.remove(token) }
  @Synchronized fun retainForClaim(owner: String, token: String) {
    check(owner, token)
    leases.entries.removeAll { it.key != token }
  }
  @Synchronized fun setShieldCopy(bridge: String, owner: String, name: String, activity: String) {
    InterventionValidation.owner(owner)
    InterventionValidation.require(bridge in bridges && owner !in erasing, "ERR_INTERVENTION_LEASE_EXPIRED")
    shieldCopy = CopyLease(Lease(bridge, owner), ShieldCopy(name.filterNot { it.isISOControl() }.trim().take(40), activity))
  }
  @Synchronized fun shieldCopy(owner: String): ShieldCopy? =
    shieldCopy?.takeIf { it.scope.owner == owner }?.copy
  @Synchronized internal fun shieldBridge(owner: String): String? =
    shieldCopy?.scope?.takeIf { it.owner == owner }?.bridge
  @Synchronized fun cacheGeneratedNudges(bridge: String, owner: String, token: String, activity: String, tone: String,
    messages: List<String>, fetchedAt: Long, now: Long) {
    check(owner, token)
    val scope = Lease(bridge, owner)
    InterventionValidation.require(leases[token] == scope, "ERR_INTERVENTION_LEASE_EXPIRED")
    InterventionValidation.require(tone in nudgeTones && fetchedAt in 1..now && now - fetchedAt < NUDGE_COPY_LIFETIME_MS)
    InterventionValidation.require(messages.size == 3 && messages.all { line ->
      line.isNotBlank() && line.codePointCount(0, line.length) <= 72 &&
        line.none { it.isISOControl() || it == '\u2028' || it == '\u2029' }
    })
    val lines = messages.map(String::trim)
    InterventionValidation.require(lines.map { it.lowercase() }.distinct().size == 3)
    val key = activity to tone
    val previous = generatedNudges[key]
    if (previous?.scope != scope || previous.fetchedAt <= fetchedAt) {
      generatedNudges[key] = if (previous?.scope == scope && previous.messages == lines) {
        previous.copy(fetchedAt = fetchedAt)
      } else GeneratedNudges(scope, lines, fetchedAt)
    }
  }
  @Synchronized fun generatedGoalLine(owner: String, tone: String, session: AppSession, kind: SessionNudgeKind, now: Long): String? {
    if (kind != SessionNudgeKind.GOAL) return null
    val context = shieldCopy ?: return null
    val pack = generatedNudges[context.copy.activity to tone] ?: return null
    if (context.scope.owner != owner || pack.scope != context.scope || now < pack.fetchedAt ||
      now - pack.fetchedAt >= NUDGE_COPY_LIFETIME_MS) return null
    val quarter = session.nudgeQuarter
    val offset = quarter % pack.messages.size
    val checkpoint = NudgeCheckpoint(session.id, quarter)
    pack.shown[checkpoint]?.let { return it }
    val recent = pack.shown.values.toList().takeLast(2)
    val ordered = pack.messages.drop(offset) + pack.messages.take(offset)
    val line = ordered.first { it !in recent }
    pack.shown[checkpoint] = line
    if (pack.shown.size > 32) pack.shown.remove(pack.shown.keys.first())
    return line
  }
  @Synchronized fun setDinoHealth(bridge: String, owner: String, warningAt: Long, low: Boolean) {
    InterventionValidation.owner(owner)
    InterventionValidation.require(bridge in bridges && owner !in erasing, "ERR_INTERVENTION_LEASE_EXPIRED")
    InterventionValidation.require(warningAt > 0)
    dinoHealth = DinoHealth(Lease(bridge, owner), warningAt, low)
  }
  @Synchronized fun dinoNeedsCare(owner: String, now: Long): Boolean =
    dinoHealth?.let { it.scope.owner == owner && (it.low || now >= it.warningAt) } == true
  @Synchronized fun end(owner: String, erase: Boolean) {
    InterventionValidation.owner(owner)
    InterventionValidation.require(erase || owner !in erasing, "ERR_INTERVENTION_CLEANUP_PENDING")
    if (handoff?.scope?.owner == owner) handoff = null
    if (shieldCopy?.scope?.owner == owner) shieldCopy = null
    if (dinoHealth?.scope?.owner == owner) dinoHealth = null
    generatedNudges.entries.removeAll { it.value.scope.owner == owner }
    leases.entries.removeAll { it.value.owner == owner }; if (erase) erasing.add(owner)
  }
  @Synchronized fun erased(owner: String) { erasing.remove(owner) }
  @Synchronized fun close(bridge: String) {
    if (handoff?.scope?.bridge == bridge) handoff = null
    if (shieldCopy?.scope?.bridge == bridge) shieldCopy = null
    if (dinoHealth?.scope?.bridge == bridge) dinoHealth = null
    generatedNudges.entries.removeAll { it.value.scope.bridge == bridge }
    bridges.remove(bridge)
    leases.entries.removeAll { it.value.bridge == bridge }
  }
}
