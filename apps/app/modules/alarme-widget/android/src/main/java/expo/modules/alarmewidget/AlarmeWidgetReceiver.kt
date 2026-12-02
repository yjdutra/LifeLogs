package expo.modules.alarmewidget

import android.appwidget.AppWidgetManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent

/**
 * Quando o alarme dispara, pede ao provedor do widget uma atualização (APPWIDGET_UPDATE), que
 * a biblioteca transforma na tarefa JS de sempre. Sem widget na tela, não faz nada.
 */
class AlarmeWidgetReceiver : BroadcastReceiver() {
  override fun onReceive(contexto: Context, intent: Intent) {
    val classe = intent.getStringExtra(AlarmeWidgetModule.EXTRA_PROVEDOR) ?: return
    val provedor = ComponentName(contexto.packageName, classe)
    val ids = AppWidgetManager.getInstance(contexto).getAppWidgetIds(provedor)
    if (ids.isEmpty()) return
    val atualizar = Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE)
      .setComponent(provedor)
      .putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
    contexto.sendBroadcast(atualizar)
  }
}
