package casa.solar.painel;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;
import android.webkit.CookieManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

// O celular pessoal ligado ao Solar da casa com o app fechado: um serviço do app (o Android pede a notificação fixa
// "conectado à casa") ouve os avisos do Solar pela rede de casa (/api/eventos, com o login guardado no aparelho) e
// mostra cada aviso e cada pergunta como notificação, com os botões da pergunta. Sem Google nem Firebase: fora de
// casa, ele só espera a rede de casa voltar, e os avisos seguem pelo Telegram. A cada minuto conectado, conta ao Solar
// que o morador está em casa (presença pela conexão, que soma com a varredura da rede). Só no modo "meu celular": no
// painel da casa, a tela já fica aberta.
public class Vigia extends Service {
    static final String TAG = "SolarApp";
    static final String CANAL_FIXO = "solar-conexao";
    static final String CANAL_AVISOS = "solar-avisos";
    static final int ID_FIXA = 1;
    static final long SINAL_MS = 60000;
    // A tela do app está à vista: os avisos aparecem na página, sem notificação.
    static volatile boolean telaAberta;

    volatile boolean vivo;
    volatile boolean conectado;
    volatile HttpURLConnection atual;
    Thread laco;
    ScheduledExecutorService sinais;

    // ---------- Quando ligar ----------

    static boolean querido(SharedPreferences p) {
        return p.getString("endereco", null) != null
                && !Principal.PAINEL_DA_CASA.equals(p.getString("modo", Principal.MEU_CELULAR))
                && p.getBoolean("logado", false)
                && (p.getBoolean("avisos", true) || p.getBoolean("presenca", true));
    }

    static SharedPreferences preferencias(Context c) {
        return c.getSharedPreferences(Principal.PREFERENCIAS, Context.MODE_PRIVATE);
    }

    // Liga ou desliga conforme o que está escolhido (o modo, o login, os avisos e a presença).
    static void conferir(Context c) {
        Intent i = new Intent(c, Vigia.class);
        if (!querido(preferencias(c))) {
            c.stopService(i);
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
            else c.startService(i);
        } catch (RuntimeException e) {
            Log.w(TAG, "vigia: o Android não deixou ligar agora: " + e.getMessage());
        }
    }

    // ---------- Ciclo do serviço ----------

    @Override
    public IBinder onBind(Intent i) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        criarCanais(this);
        Notification fixa = fixa("Procurando a casa...");
        if (Build.VERSION.SDK_INT >= 34) startForeground(ID_FIXA, fixa, ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING);
        else startForeground(ID_FIXA, fixa);
    }

    @Override
    public int onStartCommand(Intent pedido, int flags, int id) {
        if (!querido(preferencias(this))) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (laco == null) {
            vivo = true;
            laco = new Thread(new Laco(), "solar-vigia");
            laco.start();
            sinais = Executors.newSingleThreadScheduledExecutor();
            sinais.scheduleWithFixedDelay(new Sinal(), 5, SINAL_MS / 1000, TimeUnit.SECONDS);
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        vivo = false;
        HttpURLConnection c = atual;
        if (c != null) c.disconnect();
        if (laco != null) laco.interrupt();
        if (sinais != null) sinais.shutdownNow();
        super.onDestroy();
    }

    // ---------- A conexão com o Solar ----------

    String endereco() {
        return preferencias(this).getString("endereco", null);
    }

    static String cookie(String endereco) {
        try {
            CookieManager.getInstance().flush();
            return CookieManager.getInstance().getCookie(endereco);
        } catch (RuntimeException e) {
            return null; // sem o navegador do sistema
        }
    }

    class Laco implements Runnable {
        @Override
        public void run() {
            long espera = 5000;
            while (vivo) {
                int codigo = ouvir();
                if (!vivo) return;
                if (codigo == 401) {
                    // O login não vale mais (saiu, o administrador tirou o celular): para até entrar de novo.
                    preferencias(Vigia.this).edit().putBoolean("logado", false).commit();
                    stopSelf();
                    return;
                }
                espera = codigo == 200 ? 5000 : Math.min(espera * 2, 60000);
                try {
                    Thread.sleep(espera);
                } catch (InterruptedException e) {
                    return;
                }
            }
        }
    }

    // Ouve /api/eventos até a conexão cair. Devolve o código HTTP (0 sem conexão).
    int ouvir() {
        String base = endereco();
        String c = base == null ? null : cookie(base);
        if (base == null || c == null) return 401;
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL(base + "api/eventos").openConnection();
            con.setConnectTimeout(8000);
            con.setReadTimeout(70000); // o Solar manda um sinal a cada 25 s
            con.setRequestProperty("Cookie", c);
            con.setRequestProperty("Accept", "text/event-stream");
            atual = con;
            int codigo = con.getResponseCode();
            if (codigo != 200) return codigo;
            conectado = true;
            atualizarFixa("Conectado à casa");
            BufferedReader ler = new BufferedReader(new InputStreamReader(con.getInputStream(), "UTF-8"));
            String evento = "";
            StringBuilder dados = new StringBuilder();
            for (String linha; vivo && (linha = ler.readLine()) != null; ) {
                if (linha.isEmpty()) {
                    if (!evento.isEmpty() && dados.length() > 0) tratar(evento, dados.toString());
                    evento = "";
                    dados.setLength(0);
                } else if (linha.startsWith("event:")) {
                    evento = linha.substring(6).trim();
                } else if (linha.startsWith("data:")) {
                    dados.append(linha.substring(5).trim());
                }
            }
            return 200;
        } catch (Exception e) {
            return 0;
        } finally {
            atual = null;
            if (con != null) con.disconnect();
            if (conectado) {
                conectado = false;
                if (vivo) atualizarFixa("Procurando a casa...");
            }
        }
    }

    void tratar(String evento, String dados) {
        try {
            JSONObject d = new JSONObject(dados);
            if (evento.equals("aviso:novo")) {
                if (!telaAberta && preferencias(this).getBoolean("avisos", true)) mostrarAviso(this, d);
            } else if (evento.equals("aviso:fim")) {
                gerente(this).cancel(idDe(d.optString("chave")));
            }
        } catch (Exception e) {
            Log.w(TAG, "vigia: aviso que não deu para ler: " + e.getMessage());
        }
    }

    // A cada minuto conectado: "estou em casa" (o Solar avisa a central, como a varredura da rede).
    class Sinal implements Runnable {
        @Override
        public void run() {
            if (!conectado || !preferencias(Vigia.this).getBoolean("presenca", true)) return;
            String base = endereco();
            if (base == null) return;
            chamar(base, "presenca:sinal", new JSONArray());
        }
    }

    // POST /api/chamar { canal, args } com o login do aparelho. Devolve o "valor" da resposta (ou null).
    static JSONObject chamar(String base, String canal, JSONArray args) {
        String c = cookie(base);
        if (c == null) return null;
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL(base + "api/chamar").openConnection();
            con.setConnectTimeout(8000);
            con.setReadTimeout(40000);
            con.setDoOutput(true);
            con.setRequestMethod("POST");
            con.setRequestProperty("Content-Type", "application/json");
            con.setRequestProperty("Cookie", c);
            byte[] corpo = new JSONObject().put("canal", canal).put("args", args).toString().getBytes("UTF-8");
            OutputStream out = con.getOutputStream();
            out.write(corpo);
            out.close();
            if (con.getResponseCode() != 200) return null;
            InputStream in = con.getInputStream();
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[2048];
            for (int n; (n = in.read(buf)) > 0 && b.size() < 65536; ) b.write(buf, 0, n);
            JSONObject r = new JSONObject(b.toString("UTF-8"));
            JSONObject valor = r.optJSONObject("valor");
            return valor != null ? valor : new JSONObject().put("ok", r.optBoolean("ok")).put("mensagem", r.optString("mensagem"));
        } catch (Exception e) {
            return null;
        } finally {
            if (con != null) con.disconnect();
        }
    }

    // ---------- Notificações ----------

    static NotificationManager gerente(Context c) {
        return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
    }

    static void criarCanais(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel fixo = new NotificationChannel(CANAL_FIXO, "Conexão com a casa", NotificationManager.IMPORTANCE_MIN);
        fixo.setDescription("Fica enquanto o app ouve os avisos da casa. Pode esconder nas configurações do Android.");
        fixo.setShowBadge(false);
        NotificationChannel avisos = new NotificationChannel(CANAL_AVISOS, "Avisos e perguntas da casa", NotificationManager.IMPORTANCE_HIGH);
        avisos.setDescription("Os avisos e as perguntas da casa, com os botões para responder.");
        gerente(c).createNotificationChannel(fixo);
        gerente(c).createNotificationChannel(avisos);
    }

    @SuppressWarnings("deprecation")
    static Notification.Builder construtor(Context c, String canal) {
        return Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, canal) : new Notification.Builder(c);
    }

    static int imutavel() {
        return Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
    }

    static PendingIntent abrirApp(Context c) {
        Intent abrir = new Intent(c, Principal.class);
        abrir.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, 0, abrir, PendingIntent.FLAG_UPDATE_CURRENT | imutavel());
    }

    @SuppressWarnings("deprecation")
    Notification fixa(String texto) {
        return construtor(this, CANAL_FIXO)
                .setSmallIcon(R.drawable.notificacao)
                .setContentTitle("Solar")
                .setContentText(texto)
                .setContentIntent(abrirApp(this))
                .setOngoing(true)
                .setShowWhen(false)
                .setPriority(Notification.PRIORITY_MIN)
                .build();
    }

    void atualizarFixa(String texto) {
        gerente(this).notify(ID_FIXA, fixa(texto));
    }

    static int idDe(String chave) {
        int id = chave.hashCode();
        return id == ID_FIXA ? id + 1 : id;
    }

    // O aviso (ou a pergunta, com um botão para cada opção) numa notificação.
    @SuppressWarnings("deprecation")
    static void mostrarAviso(Context c, JSONObject d) {
        String chave = d.optString("chave");
        String titulo = d.optString("titulo");
        String texto = d.optString("texto");
        if (chave.isEmpty() || texto.isEmpty()) return;
        Notification.Builder n = construtor(c, CANAL_AVISOS)
                .setSmallIcon(R.drawable.notificacao)
                .setContentTitle(titulo.isEmpty() ? (d.optString("tipo").equals("pergunta") ? "Pergunta da casa" : "Aviso da casa") : titulo)
                .setContentText(texto)
                .setStyle(new Notification.BigTextStyle().bigText(texto))
                .setContentIntent(abrirApp(c))
                .setAutoCancel(true)
                .setPriority(Notification.PRIORITY_HIGH)
                .setDefaults(Notification.DEFAULT_ALL)
                .setCategory(d.optString("tipo").equals("pergunta") ? Notification.CATEGORY_MESSAGE : Notification.CATEGORY_REMINDER);
        long ate = d.optLong("ate", 0);
        if (Build.VERSION.SDK_INT >= 26 && ate > System.currentTimeMillis()) n.setTimeoutAfter(ate - System.currentTimeMillis());
        JSONArray opcoes = d.optJSONArray("opcoes");
        if (opcoes != null) {
            for (int i = 0; i < opcoes.length() && i < 3; i++) {
                JSONObject o = opcoes.optJSONObject(i);
                if (o == null) continue;
                Intent r = new Intent(c, Responder.class);
                r.putExtra("chave", chave);
                r.putExtra("id", d.optString("id"));
                r.putExtra("valor", o.optString("valor"));
                r.putExtra("rotulo", o.optString("rotulo"));
                r.putExtra("titulo", titulo);
                PendingIntent p = PendingIntent.getBroadcast(c, (chave + ":" + i).hashCode(), r, PendingIntent.FLAG_UPDATE_CURRENT | imutavel());
                n.addAction(new Notification.Action.Builder(0, o.optString("rotulo"), p).build());
            }
        }
        gerente(c).notify(idDe(chave), n.build());
    }

    // Depois de responder: a notificação vira o resultado, sem botões, e some sozinha.
    @SuppressWarnings("deprecation")
    static void mostrarResultado(Context c, String chave, String titulo, String texto) {
        Notification.Builder n = construtor(c, CANAL_AVISOS)
                .setSmallIcon(R.drawable.notificacao)
                .setContentTitle(titulo.isEmpty() ? "Pergunta da casa" : titulo)
                .setContentText(texto)
                .setContentIntent(abrirApp(c))
                .setAutoCancel(true)
                .setOnlyAlertOnce(true);
        if (Build.VERSION.SDK_INT >= 26) n.setTimeoutAfter(15000);
        gerente(c).notify(idDe(chave), n.build());
    }
}
