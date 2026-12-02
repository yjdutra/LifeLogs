package expo.modules.alarmewidget

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Alarme da troca de período do widget de ofensiva (05:00, 12:00, 18:00 e 00:00 no fuso do
 * usuário). O JS calcula o instante; aqui só se agenda um alarme inexato com janela de 5 min
 * (sem permissão de alarme exato). Cada agendamento substitui o anterior.
 */
class AlarmeWidgetModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AlarmeWidget")

    Function("agendar") { emMillis: Double, classeDoProvedor: String ->
      val contexto = appContext.reactContext ?: return@Function false
      agendar(contexto, emMillis.toLong(), classeDoProvedor)
      true
    }
  }

  companion object {
    const val EXTRA_PROVEDOR = "provedor"
    private const val JANELA_MS = 5 * 60 * 1000L

    fun agendar(contexto: Context, emMillis: Long, classeDoProvedor: String) {
      val alarmes = contexto.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      val intent = Intent(contexto, AlarmeWidgetReceiver::class.java)
        .putExtra(EXTRA_PROVEDOR, classeDoProvedor)
      val pendente = PendingIntent.getBroadcast(
        contexto,
        0,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      // RTC (sem acordar o aparelho): com a tela apagada, o alarme chega quando ela acender.
      alarmes.setWindow(AlarmManager.RTC, emMillis, JANELA_MS, pendente)
    }
  }
}
