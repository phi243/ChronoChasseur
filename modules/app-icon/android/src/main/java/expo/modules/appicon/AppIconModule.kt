package expo.modules.appicon

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.view.View
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Choix de l'icône de l'app sur l'écran d'accueil du téléphone.
 *
 * L'icône d'origine est celle de MainActivity ; chaque autre icône est un
 * « activity-alias » du manifeste (cf. plugins/withAppIcons.js). Une seule
 * entrée est active à la fois. Le changement est appliqué quand l'app n'est plus
 * visible : le faire pendant qu'elle est affichée la fermerait. Une fenêtre du
 * téléphone posée par-dessus (autorisation, partage) ne compte pas.
 */
class AppIconModule : Module() {
  private var pending: String? = null
  private val handler = Handler(Looper.getMainLooper())
  private val applyOnceHidden = object : Runnable {
    override fun run() {
      if (pending == null) return
      val view = appContext.currentActivity?.window?.decorView
      if (view != null && view.windowVisibility == View.VISIBLE) handler.postDelayed(this, CHECK_MS) else apply()
    }
  }

  private val context: Context
    get() = requireNotNull(appContext.reactContext)

  private fun component(icon: String): ComponentName {
    val name = if (icon == DEFAULT) ".MainActivity" else ".Icone_$icon"
    return ComponentName(context.packageName, context.packageName + name)
  }

  private fun current(): String {
    val pm = context.packageManager
    return OTHERS.firstOrNull {
      pm.getComponentEnabledSetting(component(it)) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED
    } ?: DEFAULT
  }

  private fun apply() {
    val target = pending ?: return
    pending = null
    if (target == current()) return
    val pm = context.packageManager
    // D'abord activer la nouvelle entrée, puis retirer les autres : l'app ne
    // disparaît jamais de l'écran d'accueil.
    pm.setComponentEnabledSetting(
      component(target), PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP
    )
    (OTHERS + DEFAULT).filter { it != target }.forEach {
      pm.setComponentEnabledSetting(
        component(it), PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP
      )
    }
  }

  override fun definition() = ModuleDefinition {
    Name("AppIcon")

    Function("current") { pending ?: current() }

    Function("choose") { icon: String ->
      if (icon == DEFAULT || icon in OTHERS) pending = icon
    }

    OnActivityEntersBackground { if (pending != null) handler.postDelayed(applyOnceHidden, CHECK_MS) }
    OnActivityEntersForeground { handler.removeCallbacks(applyOnceHidden) }
  }

  companion object {
    private const val DEFAULT = "montgolfiere"
    private const val CHECK_MS = 500L
    private val OTHERS = listOf("fiche", "sceau", "sablier")
  }
}
