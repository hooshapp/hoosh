package expo.modules.hooshusage

import android.app.Activity
import android.app.Dialog
import android.content.res.ColorStateList
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.os.Handler
import android.text.Editable
import android.text.TextWatcher
import android.util.LruCache
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.WindowInsets
import android.view.inputmethod.InputMethodManager
import android.widget.Button
import android.widget.ListView
import android.widget.ScrollView
import android.widget.BaseAdapter
import android.widget.CheckBox
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import java.util.Locale
import java.util.concurrent.ExecutorService
import java.util.concurrent.atomic.AtomicBoolean

/** Native labels/icons stay in this native window; only count/revision leave its controller. */
internal class SelectionPreviewDialog(
  private val activity: Activity,
  private val rows: List<LauncherAppCatalog.Row>,
  previous: Set<String>,
  private val worker: ExecutorService,
  private val main: Handler,
  private val cancelled: AtomicBoolean,
  private val onCancel: () -> Unit,
  private val onConfirm: (Set<String>) -> Unit,
  private val editingSavedDraft: Boolean = false,
) {
  private val available = rows.map { it.key }.toSet()
  private val draft = previous.intersect(available).toMutableSet()
  private val missing = previous.size - draft.size
  private val status = TextView(activity)
  private val search = EditText(activity)
  private val cache = LruCache<String, Drawable>(16)
  private val failedIcons = mutableSetOf<String>()
  private var filtered = rows
  private var busy = false
  private val adapter = RowsAdapter()
  private val dialog: Dialog
  private val confirm = Button(activity)
  private val clear = Button(activity)

  // Match the warm Settings editor while keeping app identities on-device.
  private val ink = 0xff3d2800.toInt()
  private val green = 0xff08734e.toInt()
  private val regular = Typeface.createFromAsset(activity.assets, "SpaceGrotesk_400Regular.ttf")
  private val bold = Typeface.createFromAsset(activity.assets, "SpaceGrotesk_700Bold.ttf")
  private fun surface(fill: Int, outline: Int) = GradientDrawable().apply {
    cornerRadius = dp(14).toFloat()
    setColor(fill)
    setStroke(dp(1), outline)
  }

  init {
    val header = LinearLayout(activity).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(4), dp(4), dp(4), dp(4))
    }
    header.addView(TextView(activity).apply {
      text = if (editingSavedDraft) "Choose distracting apps" else "Choose apps temporarily"
      typeface = bold
      setTextColor(ink)
      textSize = 24f
      if (Build.VERSION.SDK_INT >= 28) isAccessibilityHeading = true
    })
    header.addView(TextView(activity).apply {
      typeface = regular
      setTextColor(0xff625d54.toInt())
      setPadding(0, dp(4), 0, dp(10))
      text = if (missing > 0)
        "$missing previously chosen apps are unavailable. Confirm to remove them."
      else if (editingSavedDraft) "Names stay on this phone. Save your choices on the next screen."
      else "Names stay on this phone. Nothing is saved or blocked."
    })
    search.hint = "Search apps"
    search.typeface = regular
    search.setTextColor(ink)
    search.setHintTextColor(0xff625d54.toInt())
    search.background = surface(0xffffffff.toInt(), 0xff9a8662.toInt())
    search.setPadding(dp(14), dp(8), dp(14), dp(8))
    search.minHeight = dp(48)
    search.setSingleLine(true)
    search.inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
    if (Build.VERSION.SDK_INT >= 26) search.importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
    status.accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
    search.addTextChangedListener(object : TextWatcher {
      override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
      override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
        val query = s?.toString().orEmpty().trim().lowercase(Locale.getDefault())
        filtered = rows.filter { it.label.lowercase(Locale.getDefault()).contains(query) }
        adapter.notifyDataSetChanged()
        updateStatus()
      }
      override fun afterTextChanged(s: Editable?) = Unit
    })
    // A full-height app-owned window avoids platform AlertDialog button clipping
    // at enlarged font sizes. Weighted regions remain scrollable above the IME.
    val content = LinearLayout(activity).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(12), dp(8), dp(12), dp(8))
      setBackgroundColor(0xfffff1dd.toInt())
      if (Build.VERSION.SDK_INT >= 30) {
        setOnApplyWindowInsetsListener { view, insets ->
          val safe = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
          view.setPadding(dp(12) + safe.left, dp(8) + safe.top, dp(12) + safe.right, dp(8) + safe.bottom)
          insets
        }
      } else fitsSystemWindows = true
    }
    content.addView(ScrollView(activity).apply { addView(header); isFillViewport = false },
      LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
    content.addView(search)
    status.typeface = bold
    status.setTextColor(green)
    status.setPadding(dp(6), dp(8), dp(6), dp(8))
    content.addView(status)
    content.addView(ListView(activity).apply {
      background = surface(0xfffffaf2.toInt(), 0xffe8d5b0.toInt())
      setPadding(dp(2), dp(2), dp(2), dp(2))
      divider = android.graphics.drawable.ColorDrawable(0xffe8dcc8.toInt())
      dividerHeight = dp(1)
      adapter = this@SelectionPreviewDialog.adapter
    },
      LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 3f))
    confirm.text = if (editingSavedDraft) "Use these choices" else "Use temporarily"
    confirm.setOnClickListener { if (!busy) onConfirm(draft.toSet()) }
    clear.text = "Clear checks"
    clear.setOnClickListener { if (!busy) { draft.clear(); adapter.notifyDataSetChanged(); updateStatus() } }
    val cancel = Button(activity).apply {
      text = "Cancel"
      setOnClickListener { onCancel() }
    }
    listOf(confirm, clear, cancel).forEach { button ->
      button.typeface = bold
      button.isAllCaps = false
      button.minHeight = dp(48)
      button.setTextColor(if (button === confirm) 0xff0b3320.toInt() else ink)
      val card = if (button === confirm) surface(0xff33c659.toInt(), 0xff33c659.toInt())
        else surface(0xfffffaf2.toInt(), 0xffe8d5b0.toInt())
      button.background = RippleDrawable(ColorStateList.valueOf(0x26000000), card, null)
      button.setPadding(dp(8), dp(8), dp(8), dp(8))
    }
    content.addView(confirm, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
      topMargin = dp(8)
    })
    content.addView(LinearLayout(activity).apply {
      orientation = if (activity.resources.configuration.fontScale > 1.3f) LinearLayout.VERTICAL else LinearLayout.HORIZONTAL
      listOf(cancel, clear).forEach { button ->
        val sideBySide = orientation == LinearLayout.HORIZONTAL
        addView(button, LinearLayout.LayoutParams(if (sideBySide) 0 else ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.WRAP_CONTENT, if (sideBySide) 1f else 0f).apply {
          topMargin = dp(6)
          if (sideBySide && button === clear) marginStart = dp(8)
        })
      }
    })
    dialog = Dialog(activity, android.R.style.Theme_DeviceDefault_Light_NoActionBar).apply {
      setTitle(if (editingSavedDraft) "Choose distracting apps" else "Choose apps temporarily")
      setContentView(content)
      if (Build.VERSION.SDK_INT >= 28) content.accessibilityPaneTitle = titleForAccessibility()
      setOwnerActivity(activity)
      setCanceledOnTouchOutside(false)
      setOnCancelListener { onCancel() }
      setOnDismissListener { cache.evictAll(); failedIcons.clear(); onCancel() }
      setOnShowListener {
        if (Build.VERSION.SDK_INT >= 30) {
          val bars = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
            android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
          window?.insetsController?.setSystemBarsAppearance(bars, bars)
        }
        window?.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        window?.clearFlags(WindowManager.LayoutParams.FLAG_ALT_FOCUSABLE_IM)
        window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        cancel.requestFocus()
      }
    }
    updateStatus()
  }

  private fun titleForAccessibility() = if (editingSavedDraft) "Choose distracting apps" else "Choose apps temporarily"
  fun show() = dialog.show()
  fun hasFocus() = dialog.window?.decorView?.hasWindowFocus() == true
  fun setBusy() {
    busy = true
    search.isEnabled = false
    confirm.isEnabled = false
    clear.isEnabled = false
    status.text = "Checking availability…"
    adapter.notifyDataSetChanged()
  }
  fun dismiss() {
    val ime = activity.getSystemService(InputMethodManager::class.java)
    ime?.hideSoftInputFromWindow(search.windowToken, 0)
    dialog.dismiss()
    cache.evictAll()
  }
  private fun dp(value: Int) = (value * activity.resources.displayMetrics.density).toInt()
  private fun updateStatus() {
    val results = when (filtered.size) {
      0 -> "No matches"
      1 -> "1 match"
      else -> "${filtered.size} matches"
    }
    status.text = "${draft.size} selected · $results"
  }

  private inner class RowsAdapter : BaseAdapter() {
    override fun getCount() = filtered.size
    override fun getItem(position: Int) = filtered[position]
    override fun getItemId(position: Int) = position.toLong()
    override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
      val row = getItem(position)
      val container = (convertView as? LinearLayout) ?: LinearLayout(activity).apply {
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        orientation = LinearLayout.HORIZONTAL
        gravity = android.view.Gravity.CENTER_VERTICAL
        setPadding(dp(16), dp(4), dp(16), dp(4))
        minimumHeight = dp(56)
        addView(ImageView(activity).apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }, LinearLayout.LayoutParams(dp(32), dp(32)))
        addView(CheckBox(activity).apply {
          typeface = bold
          setTextColor(ink)
          minHeight = dp(48)
          buttonTintList = ColorStateList.valueOf(green)
          layoutDirection = View.LAYOUT_DIRECTION_RTL
          textDirection = View.TEXT_DIRECTION_FIRST_STRONG
          gravity = android.view.Gravity.CENTER_VERTICAL or android.view.Gravity.LEFT
          setPadding(dp(12), 0, dp(8), 0)
        }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
      }
      val image = container.getChildAt(0) as ImageView
      val checkbox = container.getChildAt(1) as CheckBox
      checkbox.setOnCheckedChangeListener(null)
      checkbox.text = row.label
      checkbox.isChecked = row.key in draft
      checkbox.isEnabled = !busy
      checkbox.setOnCheckedChangeListener { _, checked ->
        if (!busy) { if (checked) draft.add(row.key) else draft.remove(row.key); updateStatus() }
      }
      container.setOnClickListener { if (!busy) checkbox.performClick() }
      container.isFocusable = false
      image.tag = row.key
      image.setImageResource(android.R.drawable.sym_def_app_icon)
      val cached = cache.get(row.key)
      if (cached != null) image.setImageDrawable(cached.constantState?.newDrawable() ?: cached)
      else if (row.key !in failedIcons && !cancelled.get()) {
        worker.execute {
          if (cancelled.get()) return@execute
          val loaded = try { row.resolution.loadIcon(activity.packageManager) } catch (_: Exception) { null }
          main.post {
            if (cancelled.get()) return@post
            if (loaded == null) failedIcons.add(row.key) else cache.put(row.key, loaded)
            if (image.tag == row.key && loaded != null) image.setImageDrawable(loaded)
          }
        }
      }
      return container
    }
  }
}
