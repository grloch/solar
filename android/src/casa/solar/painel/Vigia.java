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
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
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

// O celular pessoal ligado ao Solar da casa com o app fechado: um serviço do app (o Android pede a notificação fixa
// "conectado à casa") ouve os avisos do Solar pela rede de casa (/api/eventos, com o login guardado no aparelho) e
// mostra cada aviso e cada pergunta como notificação, com os botões da pergunta. Sem Google nem Firebase: fora de
// casa, ele só espera a rede de casa voltar (o Android avisa quando uma rede chega), e os avisos seguem pelo Telegram.
// Com "Contar que estou em casa", a conexão vai com ?presenca=1 e o Solar conta o morador em casa enquanto ela está
// aberta: quem marca o tempo é o Solar, porque o relógio do app para quando o Android dorme (Doze), e o que chega pela
// conexão acorda o celular. Só no modo "meu celular": no painel da casa, a tela já fica aberta.
public class Vigia extends Service {
    static final String TAG = "SolarApp";
    static final String CANAL_FIXO = "solar-conexao";
    static final String CANAL_AVISOS = "solar-avisos";
    static final int ID_FIXA = 1;
    // A tela do app está à vista: os avisos aparecem na página, sem notificação.
    static volatile boolean telaAberta;

    volatile boolean vivo;
    volatile boolean conectado;
    volatile HttpURLConnection atual;
    volatile boolean presencaNaConexao;
    volatile boolean ja; // pediram para conectar agora (mesmo que o laço ainda não esteja esperando)
    final Object trava = new Object();
    Thread laco;
    ConnectivityManager.NetworkCallback redes;
    PowerManager.WakeLock acordado;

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
        T.iniciar(this);
        criarCanais(this);
        Notification fixa = fixa(T.t("Procurando a casa..."));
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
            acordado = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "solar:vigia");
            acordado.setReferenceCounted(false);
            ouvirRedes();
            laco = new Thread(new Laco(), "solar-vigia");
            laco.start();
        } else if (presencaNaConexao != preferencias(this).getBoolean("presenca", true)) {
            // Ligou ou desligou "Contar que estou em casa": a conexão recomeça com (ou sem) o ?presenca=1.
            HttpURLConnection c = atual;
            if (c != null) c.disconnect();
            acordar();
        } else {
            acordar();
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        vivo = false;
        HttpURLConnection c = atual;
        if (c != null) c.disconnect();
        if (laco != null) laco.interrupt();
        if (redes != null) {
            try {
                ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(redes);
            } catch (RuntimeException e) {
                // já tinha saído
            }
        }
        if (acordado != null && acordado.isHeld()) acordado.release();
        super.onDestroy();
    }

    // Segura o celular acordado por alguns segundos (conectar, mostrar um aviso): o resto do tempo ele dorme à vontade.
    void ficarAcordado(long ms) {
        try {
            if (acordado != null) acordado.acquire(ms);
        } catch (RuntimeException e) {
            // sem a permissão: segue sem
        }
    }

    // Tenta conectar agora, sem esperar o fim da espera entre tentativas.
    void acordar() {
        ficarAcordado(15000);
        synchronized (trava) {
            ja = true;
            trava.notifyAll();
        }
    }

    // Uma rede chegou (o Wi-Fi de casa voltou): conecta na hora.
    void ouvirRedes() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            redes = new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(Network rede) {
                    if (!conectado) acordar();
                }
            };
            NetworkRequest pedido = new NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build();
            cm.registerNetworkCallback(pedido, redes);
        } catch (RuntimeException e) {
            redes = null;
            Log.w(TAG, "vigia: sem o aviso das redes: " + e.getMessage());
        }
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
                    synchronized (trava) {
                        if (!ja) trava.wait(espera);
                        if (ja) espera = 5000; // acordado: a próxima espera recomeça curta
                        ja = false;
                    }
                } catch (InterruptedException e) {
                    return;
                }
            }
        }
    }

    // Ouve /api/eventos até a conexão cair. Devolve o código HTTP (0 sem conexão).
    int ouvir() {
        String base = Seguro.base(this, endereco());
        String c = base == null ? null : cookie(base);
        if (base == null || c == null) return 401;
        HttpURLConnection con = null;
        boolean presenca = preferencias(this).getBoolean("presenca", true);
        presencaNaConexao = presenca;
        try {
            con = Seguro.abrir(this, base + (presenca ? "api/eventos?presenca=1" : "api/eventos"));
            con.setConnectTimeout(8000);
            con.setReadTimeout(70000); // o Solar manda um sinal a cada 25 s
            con.setRequestProperty("Cookie", c);
            con.setRequestProperty("Accept", "text/event-stream");
            atual = con;
            int codigo = con.getResponseCode();
            if (codigo != 200) return codigo;
            conectado = true;
            atualizarFixa(T.t("Conectado à casa"));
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
                if (vivo) atualizarFixa(T.t("Procurando a casa..."));
            }
        }
    }

    void tratar(String evento, String dados) {
        ficarAcordado(5000);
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

    // POST /api/chamar { canal, args } com o login do aparelho. Devolve o "valor" da resposta (ou null).
    static JSONObject chamar(Context contexto, String endereco, String canal, JSONArray args) {
        String base = Seguro.base(contexto, endereco);
        String c = cookie(base);
        if (c == null) return null;
        HttpURLConnection con = null;
        try {
            con = Seguro.abrir(contexto, base + "api/chamar");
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
        NotificationChannel fixo = new NotificationChannel(CANAL_FIXO, T.t("Conexão com a casa"), NotificationManager.IMPORTANCE_MIN);
        fixo.setDescription(T.t("Fica enquanto o app ouve os avisos da casa. Pode esconder nas configurações do Android."));
        fixo.setShowBadge(false);
        NotificationChannel avisos = new NotificationChannel(CANAL_AVISOS, T.t("Avisos e perguntas da casa"), NotificationManager.IMPORTANCE_HIGH);
        avisos.setDescription(T.t("Os avisos e as perguntas da casa, com os botões para responder."));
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

    // O texto do aviso no idioma do app: as rotinas da casa mandam também o modelo e os valores; sem eles, o texto
    // como veio (traduzido se for uma frase do dicionário).
    static String textoDe(JSONObject d) {
        String modelo = d.optString("modelo");
        if (modelo.isEmpty()) return T.pronto(d.optString("texto"));
        JSONObject valores = d.optJSONObject("valores");
        String s = T.t(modelo);
        if (valores != null) {
            java.util.Iterator<String> chaves = valores.keys();
            while (chaves.hasNext()) {
                String k = chaves.next();
                s = s.replace("{" + k + "}", T.pronto(valores.optString(k).trim()));
            }
        }
        return s;
    }

    // O aviso (ou a pergunta, com um botão para cada opção) numa notificação.
    @SuppressWarnings("deprecation")
    static void mostrarAviso(Context c, JSONObject d) {
        String chave = d.optString("chave");
        T.iniciar(c);
        String titulo = T.pronto(d.optString("titulo"));
        String texto = textoDe(d);
        if (chave.isEmpty() || texto.isEmpty()) return;
        Notification.Builder n = construtor(c, CANAL_AVISOS)
                .setSmallIcon(R.drawable.notificacao)
                .setContentTitle(titulo.isEmpty() ? (d.optString("tipo").equals("pergunta") ? T.t("Pergunta da casa") : T.t("Aviso da casa")) : titulo)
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
                r.putExtra("rotulo", T.pronto(o.optString("rotulo")));
                r.putExtra("titulo", titulo);
                PendingIntent p = PendingIntent.getBroadcast(c, (chave + ":" + i).hashCode(), r, PendingIntent.FLAG_UPDATE_CURRENT | imutavel());
                n.addAction(new Notification.Action.Builder(0, T.pronto(o.optString("rotulo")), p).build());
            }
        }
        gerente(c).notify(idDe(chave), n.build());
    }

    // Depois de responder: a notificação vira o resultado, sem botões, e some sozinha.
    @SuppressWarnings("deprecation")
    static void mostrarResultado(Context c, String chave, String titulo, String texto) {
        Notification.Builder n = construtor(c, CANAL_AVISOS)
                .setSmallIcon(R.drawable.notificacao)
                .setContentTitle(titulo.isEmpty() ? T.t("Pergunta da casa") : titulo)
                .setContentText(texto)
                .setContentIntent(abrirApp(c))
                .setAutoCancel(true)
                .setOnlyAlertOnce(true);
        if (Build.VERSION.SDK_INT >= 26) n.setTimeoutAfter(15000);
        gerente(c).notify(idDe(chave), n.build());
    }
}
