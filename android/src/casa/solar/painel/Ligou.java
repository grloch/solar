package casa.solar.painel;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

// O aparelho ligou (ou o app acabou de se atualizar): no celular pessoal, volta a ouvir os avisos da casa (Vigia); no painel da casa, abre o painel, se ele já conhece a casa. Do Android 10 em diante o sistema só deixa abrir assim
// quando o app é a tela inicial (menu do app, "Usar como tela inicial"); aí quem abre é o próprio sistema.
public class Ligou extends BroadcastReceiver {
    @Override
    public void onReceive(Context contexto, Intent pedido) {
        // Também depois de o app se atualizar (o Android para o app para trocar a versão).
        if (!Intent.ACTION_BOOT_COMPLETED.equals(pedido.getAction()) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(pedido.getAction())) return;
        android.content.SharedPreferences p = contexto.getSharedPreferences(Principal.PREFERENCIAS, Context.MODE_PRIVATE);
        Vigia.conferir(contexto);
        // Só o painel da casa abre sozinho; no celular pessoal, o app é como outro qualquer.
        if (p.getString("endereco", null) == null || !Principal.PAINEL_DA_CASA.equals(p.getString("modo", null))) return;
        Intent abrir = new Intent(contexto, Principal.class);
        abrir.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            contexto.startActivity(abrir);
        } catch (RuntimeException e) {
            // Sistema novo sem ser a tela inicial: fica para quando a pessoa abrir.
        }
    }
}
