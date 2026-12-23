package casa.solar.painel;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONArray;
import org.json.JSONObject;

// Um botão de pergunta tocado na notificação (Vigia): manda a resposta ao Solar da casa (avisos:responder, com o login
// do aparelho) e troca a notificação pelo resultado. Vale a primeira resposta, de onde vier.
public class Responder extends BroadcastReceiver {
    @Override
    public void onReceive(final Context contexto, final Intent pedido) {
        final PendingResult depois = goAsync();
        final String chave = String.valueOf(pedido.getStringExtra("chave"));
        final String titulo = pedido.getStringExtra("titulo") == null ? "" : pedido.getStringExtra("titulo");
        final String rotulo = String.valueOf(pedido.getStringExtra("rotulo"));
        T.iniciar(contexto);
        Vigia.mostrarResultado(contexto, chave, titulo, T.t("Respondendo: {opcao}...", "opcao", rotulo));
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    String base = Vigia.preferencias(contexto).getString("endereco", null);
                    JSONObject r = base == null ? null : Vigia.chamar(contexto, base, "avisos:responder", new JSONArray().put(pedido.getStringExtra("id")).put(pedido.getStringExtra("valor")));
                    String texto;
                    if (r == null) texto = T.t("Não deu para responder: o Solar da casa não respondeu (fora de casa? responda pelo Telegram).");
                    else if (r.optBoolean("ok")) texto = T.t("Respondido: {opcao}.", "opcao", rotulo);
                    else texto = r.optString("mensagem", T.t("Não deu certo."));
                    Vigia.mostrarResultado(contexto, chave, titulo, texto);
                } finally {
                    depois.finish();
                }
            }
        }).start();
    }
}
