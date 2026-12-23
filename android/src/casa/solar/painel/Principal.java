package casa.solar.painel;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.text.InputType;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.webkit.ConsoleMessage;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.SslErrorHandler;
import android.net.http.SslError;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

// O painel: na primeira vez, a tela de conexão (o endereço do Solar da casa, digitado ou achado na rede, e o modo);
// depois, as telas do Solar (as mesmas do computador, servidas pelo src/main/painel.mjs). Dois modos: painel da casa
// (um aparelho fixo: tela cheia, sempre acesa, abre ao ligar, o voltar não sai) e meu celular (o celular pessoal, como
// um app comum). Um botão num canto, que some sozinho e volta a cada toque, abre o menu do app. A página fala com o app pela ponte
// "SolarApp" (falar em voz alta, por exemplo).
public class Principal extends Activity {
    static final String PREFERENCIAS = "solar";
    static final String PAINEL_DA_CASA = "painel";
    static final String MEU_CELULAR = "pessoal";
    static final int PORTA = 8133; // a do painel (PORTA_PADRAO, painel.mjs); o Solar do código usa a seguinte
    static final int CHROME_MINIMO = 87; // o alvo das telas (vite.config.mjs)
    static final int FUNDO = Color.parseColor("#121212");
    static final int PAINEL = Color.parseColor("#262626");
    static final int TEXTO = Color.parseColor("#ececec");
    static final int APAGADO = Color.parseColor("#9a9a9a");
    static final int SOL = Color.parseColor("#f5a524");
    static final int ERRO = Color.parseColor("#f2555a");
    static final long BOTAO_SOME_MS = 5000;
    static final String APK = "application/vnd.android.package-archive";
    static final long CONFERIR_APP_MS = 30 * 60 * 1000L; // de quanto em quanto tempo perguntar ao Solar se há app novo
    static final long DEPOIS_MS = 24 * 60 * 60 * 1000L; // "Depois": não pergunta da mesma versão por um dia

    SharedPreferences preferencias;
    FrameLayout raiz;
    WebView web;
    // Sem conexão com o Solar (fora de casa, ou ele fechado): a tela do app por cima, com o dia guardado (meu celular)
    // e os botões de tentar de novo e trocar de casa sempre à vista.
    ScrollView cortina;
    LinearLayout foraConteudo;
    boolean foraPelaPagina; // a página avisou que perdeu o Solar (a conexão caiu com ela aberta)
    ImageView botao;
    // A página tem o menu do app dentro do dela (o menu do Solar): o botão do canto some. Volta sozinho quando a
    // página não tem menu (entrar, Solar fora do ar, página que não abriu), para nunca faltar "Trocar de casa".
    boolean menuNaPagina = false;
    TextToSpeech voz;
    boolean vozPronta;
    String endereco;
    boolean falhou;
    final Handler h = new Handler(Looper.getMainLooper());
    // Classes com nome, e não anônimas no campo: o d8 quebra com classe anônima criada fora de um método.
    class EsconderBotao implements Runnable {
        @Override
        public void run() {
            if (botao != null) botao.animate().alpha(0f).setDuration(600).start();
        }
    }

    class TentarDeNovo implements Runnable {
        @Override
        public void run() {
            if (web != null && falhou) abrirPagina();
        }
    }

    final Runnable esconderBotao = new EsconderBotao();
    final Runnable tentarDeNovo = new TentarDeNovo();

    @Override
    protected void onCreate(Bundle salvo) {
        super.onCreate(salvo);
        T.iniciar(this);
        preferencias = getSharedPreferences(PREFERENCIAS, MODE_PRIVATE);
        getWindow().setStatusBarColor(FUNDO);
        getWindow().setNavigationBarColor(FUNDO);
        getWindow().getDecorView().setBackgroundColor(FUNDO);
        aplicarModo();
        raiz = new FrameLayout(this);
        raiz.setBackgroundColor(FUNDO);
        setContentView(raiz);
        voz = new TextToSpeech(this, new TextToSpeech.OnInitListener() {
            @Override
            public void onInit(int estado) {
                if (estado != TextToSpeech.SUCCESS) return;
                voz.setLanguage(new Locale("pt", "BR"));
                vozPronta = true;
            }
        });
        endereco = preferencias.getString("endereco", null);
        if (endereco == null) mostrarConexao(null);
        else abrirPainel();
    }

    boolean ehPainel() {
        return PAINEL_DA_CASA.equals(preferencias.getString("modo", MEU_CELULAR));
    }

    // Painel da casa: tela cheia, sempre acesa e por cima da tela de bloqueio. Meu celular: nada disso.
    static final int FLAGS_DO_PAINEL = WindowManager.LayoutParams.FLAG_FULLSCREEN
            | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
            | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
            | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            | WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD;

    void aplicarModo() {
        if (ehPainel()) {
            getWindow().addFlags(FLAGS_DO_PAINEL);
            telaCheia();
        } else {
            getWindow().clearFlags(FLAGS_DO_PAINEL);
            getWindow().getDecorView().setSystemUiVisibility(0);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean comFoco) {
        super.onWindowFocusChanged(comFoco);
        if (comFoco && ehPainel()) telaCheia();
    }

    void telaCheia() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    protected void onResume() {
        super.onResume();
        Vigia.telaAberta = true; // com a tela à vista, os avisos aparecem na página, sem notificação
        if (web != null) {
            retomarInstalacao();
            conferirApp();
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        Vigia.telaAberta = false;
        CookieManager.getInstance().flush(); // o login do morador fica guardado
    }

    // Os avisos com o app fechado (Vigia): o Android 13 em diante pede a permissão das notificações, uma vez. Depois
    // dela (ou sem ela), o pedido de deixar o app ligado em segundo plano.
    void pedirNotificacoes() {
        if (ehPainel()) return;
        if (android.os.Build.VERSION.SDK_INT < 33 || !preferencias.getBoolean("avisos", true)
                || checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED
                || preferencias.getBoolean("pediuNotificacoes", false)) {
            pedirBateria(false);
            return;
        }
        preferencias.edit().putBoolean("pediuNotificacoes", true).commit();
        requestPermissions(new String[] {"android.permission.POST_NOTIFICATIONS"}, 1);
    }

    @Override
    public void onRequestPermissionsResult(int pedido, String[] permissoes, int[] resultados) {
        if (pedido == 1) pedirBateria(false);
    }

    // O Android deixa mostrar as notificações do app (no 13 em diante, a pessoa pode ter recusado; em qualquer um, desligado
    // nas configurações).
    boolean notificacoesPermitidas() {
        if (android.os.Build.VERSION.SDK_INT >= 24 && !Vigia.gerente(this).areNotificationsEnabled()) return false;
        return android.os.Build.VERSION.SDK_INT < 33
                || checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED;
    }

    // As configurações das notificações do app, para liberar o que a pessoa recusou.
    void abrirNotificacoes() {
        try {
            Intent i = android.os.Build.VERSION.SDK_INT >= 26
                    ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())
                    : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
            startActivity(i);
        } catch (RuntimeException e) {
            Log.w("SolarApp", "sem as configurações das notificações: " + e.getMessage());
        }
    }

    // Sem a economia de bateria em cima do app: com ela, o Android adia a reconexão quando o celular dorme e os avisos
    // atrasam. Do 6 em diante. Pedido sozinho uma vez (sempre = pela opção do menu).
    boolean bateriaLivre() {
        if (android.os.Build.VERSION.SDK_INT < 23) return true;
        android.os.PowerManager pm = (android.os.PowerManager) getSystemService(POWER_SERVICE);
        return pm == null || pm.isIgnoringBatteryOptimizations(getPackageName());
    }

    void pedirBateria(boolean sempre) {
        if (android.os.Build.VERSION.SDK_INT < 23 || ehPainel() || bateriaLivre() || !Vigia.querido(preferencias)) return;
        if (!sempre && preferencias.getBoolean("pediuBateria", false)) return;
        preferencias.edit().putBoolean("pediuBateria", true).commit();
        try {
            startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
        } catch (RuntimeException e) {
            try {
                startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
            } catch (RuntimeException e2) {
                Log.w("SolarApp", "sem o ajuste da bateria: " + e2.getMessage());
            }
        }
    }

    @Override
    protected void onDestroy() {
        h.removeCallbacksAndMessages(null);
        if (voz != null) voz.shutdown();
        if (web != null) web.destroy();
        super.onDestroy();
    }

    // Qualquer toque traz o botão de volta por alguns segundos.
    @Override
    public boolean dispatchTouchEvent(MotionEvent e) {
        if (e.getActionMasked() == MotionEvent.ACTION_DOWN) mostrarBotao();
        return super.dispatchTouchEvent(e);
    }

    // O voltar do Android pergunta primeiro ao Solar (window.solarVoltar: fecha a janela ou o menu, volta à tela
    // anterior, à Casa). Sem para onde voltar: no celular pessoal, sai do app; no painel da casa, fica.
    @Override
    public void onBackPressed() {
        if (web == null || falhou) {
            if (!ehPainel()) super.onBackPressed();
            return;
        }
        web.evaluateJavascript("(window.solarVoltar && window.solarVoltar()) ? '1' : '0'", new android.webkit.ValueCallback<String>() {
            @Override
            public void onReceiveValue(String voltou) {
                if (!"\"1\"".equals(voltou) && !ehPainel()) Principal.super.onBackPressed();
            }
        });
    }

    // ---------- Conexão ----------

    int dp(float v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    TextView texto(String t, float tamanho, int cor) {
        TextView v = new TextView(this);
        v.setText(t);
        v.setTextSize(tamanho);
        v.setTextColor(cor);
        v.setLineSpacing(0, 1.15f);
        return v;
    }

    Button botaoDe(String t, boolean primario) {
        Button b = new Button(this);
        b.setText(t);
        b.setAllCaps(false);
        b.setTextSize(15);
        b.setTextColor(primario ? Color.BLACK : TEXTO);
        GradientDrawable forma = new GradientDrawable();
        forma.setCornerRadius(dp(24));
        forma.setColor(primario ? SOL : PAINEL);
        b.setBackground(forma);
        b.setPadding(dp(20), dp(10), dp(20), dp(10));
        return b;
    }

    LinearLayout.LayoutParams emCima(int margem) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(margem);
        return p;
    }

    // A versão do navegador do aparelho (o WebView): as telas precisam do Chrome 87 ou mais novo.
    int versaoDoNavegador() {
        try {
            Matcher m = Pattern.compile("Chrome/(\\d+)").matcher(WebSettings.getDefaultUserAgent(this));
            return m.find() ? Integer.parseInt(m.group(1)) : 0;
        } catch (RuntimeException e) {
            return 0;
        }
    }

    void mostrarConexao(String mensagem) {
        if (web != null) {
            web.destroy();
            web = null;
        }
        botao = null;
        cortina = null;
        foraConteudo = null;
        foraPelaPagina = false;
        raiz.removeAllViews();
        ScrollView rolar = new ScrollView(this);
        rolar.setFillViewport(true);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setGravity(Gravity.CENTER_HORIZONTAL);
        col.setPadding(dp(28), dp(36), dp(28), dp(28));
        rolar.addView(col, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        FrameLayout.LayoutParams centro = new FrameLayout.LayoutParams(Math.min(dp(460), getResources().getDisplayMetrics().widthPixels), ViewGroup.LayoutParams.MATCH_PARENT);
        centro.gravity = Gravity.CENTER_HORIZONTAL;
        raiz.addView(rolar, centro);

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.icone);
        col.addView(logo, new LinearLayout.LayoutParams(dp(72), dp(72)));
        TextView titulo = texto(T.t("Conectar ao Solar da casa"), 22, TEXTO);
        titulo.setTypeface(Typeface.DEFAULT_BOLD);
        titulo.setGravity(Gravity.CENTER);
        col.addView(titulo, emCima(16));
        TextView ajuda = texto(T.t("O endereço aparece no Solar do computador, em Meu perfil, no painel do celular. O Solar precisa estar aberto e este aparelho no Wi-Fi de casa."), 14, APAGADO);
        ajuda.setGravity(Gravity.CENTER);
        col.addView(ajuda, emCima(8));

        int chrome = versaoDoNavegador();
        if (chrome > 0 && chrome < CHROME_MINIMO) {
            TextView velho = texto(T.t("O navegador deste aparelho (Android System WebView {versao}) é antigo demais para as telas do Solar. Atualize o \"Android System WebView\" pela Play Store e abra o app de novo.", "versao", chrome), 14, ERRO);
            col.addView(velho, emCima(16));
        }

        final EditText campo = new EditText(this);
        campo.setHint("ex.: 192.168.1.20:8133");
        campo.setHintTextColor(APAGADO);
        campo.setTextColor(TEXTO);
        campo.setSingleLine(true);
        campo.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        campo.setImeOptions(EditorInfo.IME_ACTION_GO);
        String anterior = preferencias.getString("endereco", null);
        if (anterior != null) campo.setText(anterior.replaceFirst("^http://", "").replaceFirst("/$", ""));
        col.addView(campo, emCima(20));

        TextView rotuloModo = texto(T.t("Como vai usar este aparelho?"), 14, TEXTO);
        col.addView(rotuloModo, emCima(20));
        final Button meuCelular = botaoDe(T.t("Meu celular: como um app comum"), false);
        final Button painelDaCasa = botaoDe(T.t("Painel da casa: tela cheia e sempre acesa"), false);
        col.addView(meuCelular, emCima(8));
        col.addView(painelDaCasa, emCima(8));
        final String[] modo = {preferencias.getString("modo", MEU_CELULAR)};
        final Runnable pintarModo = new Runnable() {
            @Override
            public void run() {
                marcar(meuCelular, MEU_CELULAR.equals(modo[0]));
                marcar(painelDaCasa, PAINEL_DA_CASA.equals(modo[0]));
            }
        };
        meuCelular.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                modo[0] = MEU_CELULAR;
                pintarModo.run();
            }
        });
        painelDaCasa.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                modo[0] = PAINEL_DA_CASA;
                pintarModo.run();
            }
        });
        pintarModo.run();
        modoEscolhido = modo;

        final TextView situacao = texto(mensagem == null ? "" : mensagem, 14, mensagem == null ? APAGADO : ERRO);
        col.addView(situacao, emCima(8));

        Button conectar = botaoDe(T.t("Conectar"), true);
        col.addView(conectar, emCima(12));
        final Button procurar = botaoDe(T.t("Procurar na rede"), false);
        col.addView(procurar, emCima(10));
        final LinearLayout achados = new LinearLayout(this);
        achados.setOrientation(LinearLayout.VERTICAL);
        col.addView(achados, emCima(12));

        final Runnable tentar = new Runnable() {
            @Override
            public void run() {
                String e = normalizar(campo.getText().toString());
                if (e == null) {
                    avisar(situacao, T.t("Digite o endereço que aparece no Solar do computador."), true);
                    return;
                }
                avisar(situacao, T.t("Conectando..."), false);
                conferir(e, situacao);
            }
        };
        conectar.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                tentar.run();
            }
        });
        campo.setOnEditorActionListener(new TextView.OnEditorActionListener() {
            @Override
            public boolean onEditorAction(TextView v, int acao, KeyEvent evento) {
                tentar.run();
                return true;
            }
        });
        procurar.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                procurar.setEnabled(false);
                achados.removeAllViews();
                avisar(situacao, T.t("Procurando o Solar na rede de casa..."), false);
                procurarNaRede(new Achou() {
                    @Override
                    public void pronto(Map<String, String> casas) {
                        procurar.setEnabled(true);
                        if (casas.isEmpty()) {
                            avisar(situacao, T.t("Nenhum Solar nesta rede. Confira se o Solar está aberto no computador da casa e se este aparelho está no Wi-Fi de casa."), true);
                            return;
                        }
                        avisar(situacao, casas.size() == 1 ? T.t("Achei o Solar:") : T.t("Achei estes:"), false);
                        for (final Map.Entry<String, String> c : casas.entrySet()) {
                            Button b = botaoDe(c.getValue() + "  ·  " + c.getKey().replaceFirst("^http://", "").replaceFirst("/$", ""), false);
                            b.setOnClickListener(new View.OnClickListener() {
                                @Override
                                public void onClick(View v) {
                                    guardarEAbrir(c.getKey());
                                }
                            });
                            achados.addView(b, emCima(8));
                        }
                    }
                });
            }
        });
        // Procura sozinho ao abrir: quem usa não precisa saber o endereço.
        procurar.performClick();
    }

    String[] modoEscolhido; // o modo marcado na tela de conexão

    // O botão de opção: marcado fica com a borda do sol.
    void marcar(Button b, boolean sim) {
        GradientDrawable forma = (GradientDrawable) b.getBackground();
        forma.setStroke(dp(2), sim ? SOL : PAINEL);
        b.setTextColor(sim ? TEXTO : APAGADO);
    }

    void avisar(TextView v, String t, boolean erro) {
        v.setText(t);
        v.setTextColor(erro ? ERRO : APAGADO);
    }

    // "192.168.1.20" -> "http://192.168.1.20:8133/"; aceita com http://, com porta e com caminho.
    static String normalizar(String bruto) {
        String t = bruto.trim();
        if (t.isEmpty()) return null;
        if (!t.matches("(?i)^https?://.*")) t = "http://" + t;
        try {
            Uri u = Uri.parse(t);
            if (u.getHost() == null || u.getHost().isEmpty()) return null;
            int porta = u.getPort() > 0 ? u.getPort() : PORTA;
            return u.getScheme().toLowerCase(Locale.ROOT) + "://" + u.getHost() + ":" + porta + "/";
        } catch (RuntimeException e) {
            return null;
        }
    }

    // O nome da casa que o Solar responde em /api/casa ({ solar: true, casa: "nome", dev }), com "(desenvolvimento)" no
    // Solar do código, ou null se ali não há um Solar.
    static String casaEm(String base, int espera) {
        return casaEm(base, espera, null);
    }

    // demorou[0] fica true quando o tempo acabou sem resposta (e não quando o endereço recusou ou não é um Solar).
    static String casaEm(String base, int espera, boolean[] demorou) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(base + "api/casa").openConnection();
            c.setConnectTimeout(espera);
            c.setReadTimeout(espera * 2);
            if (c.getResponseCode() != 200) return null;
            InputStream in = c.getInputStream();
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[1024];
            for (int n; (n = in.read(buf)) > 0 && b.size() < 4096; ) b.write(buf, 0, n);
            JSONObject j = new JSONObject(b.toString("UTF-8"));
            if (!j.optBoolean("solar")) return null;
            if (j.optBoolean("seguro")) Seguro.SEGUROS.add(base);
            String nome = j.optString("casa", "");
            if (nome.isEmpty()) nome = "Solar";
            return j.optBoolean("dev") ? nome + " (desenvolvimento)" : nome;
        } catch (SocketTimeoutException e) {
            if (demorou != null) demorou[0] = true;
            return null;
        } catch (Exception e) {
            return null;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    void conferir(final String base, final TextView situacao) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                final String casa = casaEm(base, 4000);
                h.post(new Runnable() {
                    @Override
                    public void run() {
                        if (casa == null) avisar(situacao, T.t("Não achei o Solar nesse endereço. Confira se ele está aberto no computador da casa e se este aparelho está no Wi-Fi de casa."), true);
                        else guardarEAbrir(base);
                    }
                });
            }
        }).start();
    }

    void guardarEAbrir(String base) {
        endereco = base;
        Seguro.recomecar(this, base); // escolhido agora: a marca do certificado dele recomeça
        String modo = modoEscolhido != null ? modoEscolhido[0] : preferencias.getString("modo", MEU_CELULAR);
        boolean outraCasa = !base.equals(preferencias.getString("endereco", null));
        preferencias.edit().putString("endereco", base).putString("modo", modo).putBoolean("logado", !outraCasa && preferencias.getBoolean("logado", false)).commit();
        Vigia.conferir(this);
        if (!PAINEL_DA_CASA.equals(modo) && ehTelaInicial()) trocarTelaInicial(); // a tela inicial é coisa do painel
        aplicarModo();
        abrirPainel();
    }

    interface Achou {
        void pronto(Map<String, String> casas);
    }

    // Os endereços desta rede (a faixa /24 de cada placa do aparelho), um a um, nas portas do painel. Em duas voltas: na
    // primeira, rápida, o aparelho ainda não conhece boa parte dos endereços (o ARP leva mais que a espera) e o computador
    // da casa pode não responder a tempo; a segunda, com mais espera, repete o que estourou o tempo onde vale a pena (nada
    // achado, o computador que respondeu na outra porta, ou o endereço guardado). Sem ela, a busca às vezes não achava um
    // dos dois Solar (o instalado e o do código) que estão no mesmo computador.
    void procurarNaRede(final Achou achou) {
        final String guardado = preferencias.getString("endereco", null);
        new Thread(new Runnable() {
            @Override
            public void run() {
                final Map<String, String> casas = Collections.synchronizedMap(new LinkedHashMap<String, String>());
                List<String> faixas = new ArrayList<>();
                try {
                    for (NetworkInterface placa : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                        if (!placa.isUp() || placa.isLoopback()) continue;
                        for (InetAddress a : Collections.list(placa.getInetAddresses())) {
                            if (!(a instanceof Inet4Address) || !a.isSiteLocalAddress()) continue;
                            String ip = a.getHostAddress();
                            String faixa = ip.substring(0, ip.lastIndexOf('.') + 1);
                            if (!faixas.contains(faixa)) faixas.add(faixa);
                        }
                    }
                } catch (Exception e) {
                    // sem placas: nada a procurar
                }
                final List<String> lentos = Collections.synchronizedList(new ArrayList<String>());
                final Set<String> responderam = Collections.synchronizedSet(new HashSet<String>());
                ExecutorService fila = Executors.newFixedThreadPool(48);
                for (String faixa : faixas) {
                    for (int i = 1; i < 255; i++) {
                        final String host = faixa + i;
                        for (int porta : new int[] {PORTA, PORTA + 1}) {
                            final String base = "http://" + host + ":" + porta + "/";
                            fila.execute(new Runnable() {
                                @Override
                                public void run() {
                                    boolean[] demorou = {false};
                                    String casa = casaEm(base, 800, demorou);
                                    if (casa != null) casas.put(base, casa);
                                    if (demorou[0]) lentos.add(base);
                                    else responderam.add(host);
                                }
                            });
                        }
                    }
                }
                esperar(fila);
                // A segunda volta.
                final boolean nada = casas.isEmpty();
                String hostGuardado = null;
                if (guardado != null) {
                    Matcher m = Pattern.compile("^https?://([^:/]+)").matcher(guardado);
                    if (m.find()) hostGuardado = m.group(1);
                }
                ExecutorService outra = Executors.newFixedThreadPool(48);
                synchronized (lentos) {
                    for (final String base : lentos) {
                        String host = base.replaceAll("^http://([^:/]+).*$", "$1");
                        if (!nada && !responderam.contains(host) && !host.equals(hostGuardado)) continue;
                        outra.execute(new Runnable() {
                            @Override
                            public void run() {
                                String casa = casaEm(base, 2000);
                                if (casa != null) casas.put(base, casa);
                            }
                        });
                    }
                }
                esperar(outra);
                // O Solar instalado primeiro; o do código (desenvolvimento) depois.
                final Map<String, String> emOrdem = new LinkedHashMap<>();
                for (int volta = 0; volta < 2; volta++) {
                    synchronized (casas) {
                        for (Map.Entry<String, String> c : casas.entrySet()) {
                            if (c.getValue().endsWith(" (desenvolvimento)") == (volta == 1)) emOrdem.put(c.getKey(), c.getValue());
                        }
                    }
                }
                h.post(new Runnable() {
                    @Override
                    public void run() {
                        achou.pronto(emOrdem);
                    }
                });
            }
        }).start();
    }

    static void esperar(ExecutorService fila) {
        fila.shutdown();
        try {
            fila.awaitTermination(60, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            // segue com o que achou
        }
    }

    // ---------- Painel ----------

    void abrirPainel() {
        raiz.removeAllViews();
        // Depuração da página (chrome://inspect) só com a depuração USB ligada no aparelho: quem chega nela já
        // controla o celular, e assim dá para ver o erro de uma tela que quebrou no próprio painel.
        WebView.setWebContentsDebuggingEnabled(Settings.Global.getInt(getContentResolver(), Settings.Global.ADB_ENABLED, 0) == 1);
        web = new WebView(this);
        web.setBackgroundColor(FUNDO);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportMultipleWindows(false); // window.open cai no shouldOverrideUrlLoading
        s.setUserAgentString(s.getUserAgentString() + " SolarApp/" + versaoDoApp());
        CookieManager.getInstance().setAcceptCookie(true);
        web.addJavascriptInterface(new Ponte(), "SolarApp");
        web.setWebChromeClient(new Console());
        web.setWebViewClient(new WebViewClient() {
            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                if (doSolar(url)) return false;
                // Link de fora (Sympla, streaming, mapa...): abre no navegador do aparelho.
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (RuntimeException e) {
                    // nenhum app abre esse link
                }
                return true;
            }

            @Override
            @SuppressWarnings("deprecation")
            public void onReceivedError(WebView v, int codigo, String descricao, String url) {
                if (url != null && !doSolar(url)) return;
                falhou = true;
                mostrarCortina(true);
                h.removeCallbacks(tentarDeNovo);
                h.postDelayed(tentarDeNovo, 5000);
            }

            // O certificado do Solar não é de nenhuma autoridade: vale o que o app guardou dele (Seguro.java).
            @Override
            public void onReceivedSslError(WebView v, SslErrorHandler pedido, SslError erro) {
                if (doSolar(erro.getUrl()) && Seguro.confia(Principal.this, erro.getUrl(), erro.getCertificate())) {
                    pedido.proceed();
                    return;
                }
                pedido.cancel();
                if (!doSolar(erro.getUrl())) return;
                falhou = true;
                mostrarCortina(true);
                Toast.makeText(Principal.this, T.t("O Solar respondeu com outro certificado. Se ele foi reinstalado, escolha-o de novo em Trocar de casa."), Toast.LENGTH_LONG).show();
            }

            @Override
            public void onPageStarted(WebView v, String url, android.graphics.Bitmap icone) {
                falhou = false;
                menuNaPagina = false; // até a página nova dizer que tem o menu
                mostrarBotao();
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                if (!falhou) mostrarCortina(false);
                if (!falhou) conferirApp();
            }
        });
        raiz.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        cortina = new ScrollView(this);
        cortina.setFillViewport(true);
        cortina.setBackgroundColor(FUNDO);
        cortina.setVisibility(View.GONE);
        FrameLayout caixa = new FrameLayout(this);
        foraConteudo = new LinearLayout(this);
        foraConteudo.setOrientation(LinearLayout.VERTICAL);
        foraConteudo.setGravity(Gravity.CENTER_HORIZONTAL);
        foraConteudo.setPadding(dp(28), dp(36), dp(28), dp(28));
        FrameLayout.LayoutParams meio = new FrameLayout.LayoutParams(Math.min(dp(460), getResources().getDisplayMetrics().widthPixels), ViewGroup.LayoutParams.WRAP_CONTENT);
        meio.gravity = Gravity.CENTER_HORIZONTAL;
        caixa.addView(foraConteudo, meio);
        cortina.addView(caixa, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        raiz.addView(cortina, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        botao = new ImageView(this);
        botao.setImageResource(R.drawable.icone);
        botao.setContentDescription(T.t("Menu do Solar"));
        botao.setPadding(dp(8), dp(8), dp(8), dp(8));
        GradientDrawable fundoBotao = new GradientDrawable();
        fundoBotao.setShape(GradientDrawable.OVAL);
        fundoBotao.setColor(Color.argb(200, 38, 38, 38));
        botao.setBackground(fundoBotao);
        botao.setElevation(dp(6));
        FrameLayout.LayoutParams canto = new FrameLayout.LayoutParams(dp(48), dp(48));
        canto.gravity = Gravity.BOTTOM | Gravity.END;
        canto.setMargins(0, 0, dp(14), dp(14));
        raiz.addView(botao, canto);
        botao.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                abrirMenu(v);
            }
        });
        mostrarBotao();

        abrirPagina();
    }

    // As telas pelo HTTPS quando o Solar fala HTTPS (Seguro.java). Endereço guardado antes desta versão do app: pergunta
    // ao Solar antes de abrir, para o login não ir nenhuma vez sem cifra.
    void abrirPagina() {
        if (web == null || endereco == null) return;
        if (Seguro.conhecido(this, endereco)) {
            web.loadUrl(Seguro.base(this, endereco));
            return;
        }
        final String base = endereco;
        new Thread(new Runnable() {
            @Override
            public void run() {
                casaEm(base, 3000);
                Seguro.marcarSeguro(Principal.this, base, Seguro.SEGUROS.contains(base));
                h.post(new Runnable() {
                    @Override
                    public void run() {
                        if (web != null && base.equals(endereco)) web.loadUrl(Seguro.base(Principal.this, base));
                    }
                });
            }
        }).start();
    }

    // Um endereço das telas do Solar (pelo http:// guardado ou pelo https:// dele).
    boolean doSolar(String url) {
        return url != null && endereco != null && (url.startsWith(endereco) || url.startsWith(endereco.replaceFirst("^http://", "https://")));
    }

    static String diaDe(int somar) {
        Calendar c = Calendar.getInstance();
        c.add(Calendar.DAY_OF_MONTH, somar);
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(c.getTime());
    }

    // Um bloco do dia guardado: o título (Hoje, Amanhã) e as linhas do resumo.
    void blocoDoDia(String titulo, String linhas) {
        if (linhas == null || linhas.trim().isEmpty()) return;
        LinearLayout bloco = new LinearLayout(this);
        bloco.setOrientation(LinearLayout.VERTICAL);
        bloco.setPadding(dp(16), dp(14), dp(16), dp(14));
        GradientDrawable forma = new GradientDrawable();
        forma.setCornerRadius(dp(12));
        forma.setColor(PAINEL);
        bloco.setBackground(forma);
        TextView t = texto(titulo, 15, SOL);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        bloco.addView(t);
        TextView l = texto(linhas.trim(), 14, TEXTO);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(6);
        bloco.addView(l, p);
        foraConteudo.addView(bloco, emCima(12));
    }

    // Monta a tela de "sem conexão": o que houve, o dia guardado da última vez em casa (só no celular pessoal, e só o
    // desta casa) e os botões.
    void preencherFora() {
        if (foraConteudo == null) return;
        foraConteudo.removeAllViews();
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.icone);
        foraConteudo.addView(logo, new LinearLayout.LayoutParams(dp(56), dp(56)));
        TextView titulo = texto(T.t("Sem conexão com o Solar da casa"), 20, TEXTO);
        titulo.setTypeface(Typeface.DEFAULT_BOLD);
        titulo.setGravity(Gravity.CENTER);
        foraConteudo.addView(titulo, emCima(14));
        TextView ajuda = texto(T.t("O Solar só responde no Wi-Fi de casa e com ele aberto no computador. O app tenta de novo sozinho."), 14, APAGADO);
        ajuda.setGravity(Gravity.CENTER);
        foraConteudo.addView(ajuda, emCima(6));

        String json = preferencias.getString("meuDia", null);
        if (json != null && !ehPainel() && endereco != null && endereco.equals(preferencias.getString("meuDiaDe", null))) {
            try {
                JSONObject d = new JSONObject(json);
                String dia = d.optString("dia");
                boolean deHoje = dia.equals(diaDe(0));
                boolean deOntem = dia.equals(diaDe(-1));
                if (deHoje || deOntem) {
                    TextView seu = texto(T.t("O seu dia, guardado da última vez em casa:"), 14, TEXTO);
                    foraConteudo.addView(seu, emCima(22));
                    if (deHoje) {
                        blocoDoDia(T.t("Hoje"), d.optString("hoje"));
                        blocoDoDia(T.t("Amanhã"), d.optString("amanha"));
                    } else {
                        blocoDoDia(T.t("Hoje"), d.optString("amanha"));
                    }
                    long em = preferencias.getLong("meuDiaEm", 0);
                    String hora = new SimpleDateFormat("HH:mm", Locale.US).format(new java.util.Date(em));
                    TextView quando = texto(deHoje ? T.t("Guardado às {hora}.", "hora", hora) : T.t("Guardado ontem às {hora}.", "hora", hora), 12, APAGADO);
                    foraConteudo.addView(quando, emCima(8));
                }
            } catch (Exception e) {
                // o dia guardado veio estranho: fica só a explicação e os botões
            }
        }

        Button tentar = botaoDe(T.t("Tentar de novo"), true);
        foraConteudo.addView(tentar, emCima(24));
        tentar.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                foraPelaPagina = false;
                if (web != null) abrirPagina();
            }
        });
        Button trocar = botaoDe(T.t("Trocar de casa"), false);
        foraConteudo.addView(trocar, emCima(10));
        trocar.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                mostrarConexao(null);
            }
        });
    }

    void mostrarCortina(boolean sim) {
        if (cortina != null) {
            boolean ver = sim || foraPelaPagina;
            if (ver && cortina.getVisibility() != View.VISIBLE) preencherFora();
            cortina.setVisibility(ver ? View.VISIBLE : View.GONE);
        }
        mostrarBotao();
    }

    boolean semBotao() {
        return menuNaPagina && !falhou && (cortina == null || cortina.getVisibility() != View.VISIBLE);
    }

    void mostrarBotao() {
        if (botao == null) return;
        botao.setVisibility(semBotao() ? View.GONE : View.VISIBLE);
        if (semBotao()) return;
        botao.animate().cancel();
        botao.setAlpha(1f);
        h.removeCallbacks(esconderBotao);
        h.postDelayed(esconderBotao, BOTAO_SOME_MS);
    }

    boolean ehTelaInicial() {
        return getPackageManager().getComponentEnabledSetting(new ComponentName(this, getPackageName() + ".ComoInicio")) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
    }

    void abrirMenu(View ancora) {
        PopupMenu menu = new PopupMenu(this, ancora);
        menu.getMenu().add(0, 1, 0, T.t("Tela do Solar"));
        menu.getMenu().add(0, 2, 1, T.t("Recarregar"));
        if (ehPainel()) menu.getMenu().add(0, 3, 2, ehTelaInicial() ? T.t("Deixar de ser a tela inicial") : T.t("Usar como tela inicial"));
        menu.getMenu().add(0, 5, 3, ehPainel() ? T.t("Usar como meu celular") : T.t("Usar como painel da casa"));
        menu.getMenu().add(0, 4, 4, T.t("Trocar de casa"));
        menu.setOnMenuItemClickListener(new PopupMenu.OnMenuItemClickListener() {
            @Override
            public boolean onMenuItemClick(android.view.MenuItem item) {
                switch (item.getItemId()) {
                    case 1:
                        if (web != null && falhou) abrirPagina();
                        return true;
                    case 2:
                        if (web != null) abrirPagina();
                        return true;
                    case 3:
                        trocarTelaInicial();
                        return true;
                    case 4:
                        mostrarConexao(null);
                        return true;
                    case 5:
                        trocarModo();
                        return true;
                    default:
                        return false;
                }
            }
        });
        menu.show();
        mostrarBotao();
    }

    void trocarModo() {
        boolean painel = !ehPainel();
        preferencias.edit().putString("modo", painel ? PAINEL_DA_CASA : MEU_CELULAR).commit();
        if (!painel && ehTelaInicial()) trocarTelaInicial();
        aplicarModo();
        mostrarBotao();
        Vigia.conferir(this);
        if (!painel) pedirNotificacoes();
    }

    // Tela inicial: o botão Home volta ao Solar e o aparelho abre nele ao ligar. O Android pergunta qual usar.
    void trocarTelaInicial() {
        boolean ligar = !ehTelaInicial();
        getPackageManager().setComponentEnabledSetting(new ComponentName(this, getPackageName() + ".ComoInicio"),
                ligar ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                PackageManager.DONT_KILL_APP);
        if (ligar) {
            Intent inicio = new Intent(Intent.ACTION_MAIN);
            inicio.addCategory(Intent.CATEGORY_HOME);
            inicio.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                startActivity(inicio); // o Android pergunta qual tela inicial usar
            } catch (RuntimeException e) {
                // sem escolha: fica para o próximo Home
            }
        }
    }

    String versaoDoApp() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException e) {
            return "0";
        }
    }

    // ---------- Atualizar o app pelo Solar da casa ----------
    // O Solar serve o APK da versão dele (/app.apk) e diz qual é (/app.json). Ao abrir e ao voltar para o app (no
    // máximo a cada meia hora), o app pergunta; se a do Solar é mais nova, oferece atualizar, baixa dele mesmo e abre a
    // instalação (o Android sempre pede a confirmação). Só para a frente: um Solar mais velho nunca rebaixa o app.

    long conferiuApp;
    boolean atualizando;

    // "0.1.17" -> 117, a mesma conta do versionCode (scripts/android.mjs).
    static int codigoDe(String versao) {
        Matcher m = Pattern.compile("^(\\d+)\\.(\\d+)\\.(\\d+)").matcher(versao == null ? "" : versao);
        if (!m.find()) return 0;
        return Integer.parseInt(m.group(1)) * 10000 + Integer.parseInt(m.group(2)) * 100 + Integer.parseInt(m.group(3));
    }

    static String lerTexto(String url, int espera) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(espera);
            c.setReadTimeout(espera * 2);
            if (c.getResponseCode() != 200) return null;
            InputStream in = c.getInputStream();
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[1024];
            for (int n; (n = in.read(buf)) > 0 && b.size() < 4096; ) b.write(buf, 0, n);
            return b.toString("UTF-8");
        } catch (Exception e) {
            return null;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    void conferirApp() {
        final String base = endereco;
        long agora = System.currentTimeMillis();
        if (base == null || atualizando || agora - conferiuApp < CONFERIR_APP_MS) return;
        conferiuApp = agora;
        final String atual = versaoDoApp();
        new Thread(new Runnable() {
            @Override
            public void run() {
                String texto = lerTexto(base + "app.json", 5000);
                if (texto == null) return;
                final String nova;
                try {
                    nova = new JSONObject(texto).optString("versao", "");
                } catch (Exception e) {
                    return;
                }
                if (codigoDe(nova) <= codigoDe(atual)) return;
                if (nova.equals(preferencias.getString("depois", "")) && System.currentTimeMillis() - preferencias.getLong("depoisEm", 0) < DEPOIS_MS) return;
                h.post(new Runnable() {
                    @Override
                    public void run() {
                        perguntarAtualizar(base, atual, nova);
                    }
                });
            }
        }).start();
    }

    void perguntarAtualizar(final String base, String atual, final String nova) {
        if (atualizando || isFinishing()) return;
        new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setTitle(T.t("Versão nova do app"))
                .setMessage(T.t("O Solar da casa tem a versão {nova} do app (este aparelho está com a {atual}). Atualizar agora?", "nova", nova, "atual", atual))
                .setPositiveButton(T.t("Atualizar"), new android.content.DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(android.content.DialogInterface d, int qual) {
                        baixarApp(base, nova);
                    }
                })
                .setNegativeButton(T.t("Depois"), new android.content.DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(android.content.DialogInterface d, int qual) {
                        preferencias.edit().putString("depois", nova).putLong("depoisEm", System.currentTimeMillis()).commit();
                    }
                })
                .show();
    }

    // Do Android 7 em diante o APK fica na pasta do app e vai ao instalador pelo Pacote (content://); antes dele, o
    // instalador só lê um arquivo que ele alcança (file://), na pasta do app no armazenamento.
    File destinoDoApk() {
        if (android.os.Build.VERSION.SDK_INT >= 24) return Pacote.arquivo(this);
        File pasta = getExternalFilesDir(null);
        return pasta == null ? null : new File(pasta, Pacote.ARQUIVO);
    }

    void baixarApp(final String base, final String nova) {
        final File destino = destinoDoApk();
        if (destino == null) { // sem armazenamento: o navegador baixa e o Android instala
            abrirNoNavegador(base + "app.apk");
            return;
        }
        atualizando = true;
        final AlertDialog baixando = new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setMessage(T.t("Baixando a versão nova do app..."))
                .setCancelable(false)
                .show();
        new Thread(new Runnable() {
            @Override
            public void run() {
                final boolean ok = baixar(base + "app.apk", destino);
                h.post(new Runnable() {
                    @Override
                    public void run() {
                        atualizando = false;
                        try {
                            baixando.dismiss();
                        } catch (RuntimeException e) {
                            // a tela já fechou
                        }
                        if (ok) {
                            preferencias.edit().putString("instalar", nova).putLong("instalarEm", System.currentTimeMillis()).commit();
                            instalar(destino);
                        }
                        else Toast.makeText(Principal.this, T.t("Não consegui baixar a versão nova do app. Tento de novo mais tarde."), Toast.LENGTH_LONG).show();
                    }
                });
            }
        }).start();
    }

    // Baixa para um arquivo .parcial e só então troca: um APK pela metade nunca vai ao instalador.
    static boolean baixar(String url, File destino) {
        HttpURLConnection c = null;
        File parcial = new File(destino.getPath() + ".parcial");
        try {
            File pasta = destino.getParentFile();
            if (pasta != null && !pasta.isDirectory() && !pasta.mkdirs()) return false;
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(8000);
            c.setReadTimeout(30000);
            if (c.getResponseCode() != 200) return false;
            InputStream in = c.getInputStream();
            FileOutputStream out = new FileOutputStream(parcial);
            long total = 0;
            byte[] buf = new byte[16384];
            byte[] inicio = new byte[2];
            try {
                for (int n; (n = in.read(buf)) > 0; ) {
                    if (total < 2) System.arraycopy(buf, 0, inicio, (int) total, (int) Math.min(n, 2 - total));
                    out.write(buf, 0, n);
                    total += n;
                    if (total > 64L * 1024 * 1024) return false;
                }
            } finally {
                out.close();
            }
            // Um APK é um zip (começa com PK) e não é minúsculo.
            if (total < 10000 || inicio[0] != 'P' || inicio[1] != 'K') return false;
            destino.delete();
            return parcial.renameTo(destino);
        } catch (Exception e) {
            return false;
        } finally {
            if (c != null) c.disconnect();
            parcial.delete();
        }
    }

    // Ligar "Fontes desconhecidas" (Android 5 a 7) fecha o instalador em alguns aparelhos: voltando ao app logo
    // depois, ele abre a instalação de novo, uma vez. Já atualizado (ou passado o tempo), o APK baixado é apagado.
    void retomarInstalacao() {
        String pendente = preferencias.getString("instalar", "");
        if (pendente.isEmpty()) return;
        File apk = destinoDoApk();
        boolean recente = System.currentTimeMillis() - preferencias.getLong("instalarEm", 0) < 10 * 60 * 1000L;
        preferencias.edit().remove("instalar").remove("instalarEm").commit();
        if (recente && apk != null && apk.isFile() && codigoDe(pendente) > codigoDe(versaoDoApp())) instalar(apk);
        else if (apk != null) apk.delete();
    }

    void instalar(File apk) {
        Uri uri = android.os.Build.VERSION.SDK_INT >= 24
                ? Uri.parse("content://" + getPackageName() + ".pacote/" + Pacote.ARQUIVO)
                : Uri.fromFile(apk);
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(uri, APK);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            startActivity(i); // do Android 8 em diante, na primeira vez, ele pede para liberar a instalação por este app
        } catch (RuntimeException e) {
            abrirNoNavegador(endereco + "app.apk");
        }
    }

    void abrirNoNavegador(String url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (RuntimeException e) {
            Toast.makeText(this, url, Toast.LENGTH_LONG).show();
        }
    }

    // A ponte com a página: window.SolarApp.falar("texto"), parar(), versao().
    class Ponte {
        // O idioma de quem entrou (a página conta ao abrir): o menu e as notificações do app seguem ele.
        @JavascriptInterface
        public void idioma(String idioma) {
            T.usar(Principal.this, idioma);
        }

        @JavascriptInterface
        public void falar(String texto) {
            if (!vozPronta || texto == null) return;
            String t = texto.length() > 600 ? texto.substring(0, 600) : texto;
            voz.speak(t, TextToSpeech.QUEUE_ADD, null, "solar" + System.nanoTime());
        }

        @JavascriptInterface
        public void parar() {
            if (vozPronta) voz.stop();
        }

        @JavascriptInterface
        public String versao() {
            return versaoDoApp();
        }

        // "painel" (o aparelho fixo da casa) ou "pessoal" (o celular de alguém).
        @JavascriptInterface
        public String modo() {
            return ehPainel() ? PAINEL_DA_CASA : MEU_CELULAR;
        }

        // A página perdeu o Solar (true) ou achou de novo (false): a tela de "sem conexão" do app aparece por cima.
        @JavascriptInterface
        public void foraDeCasa(final boolean sim) {
            runOnUiThread(new ForaDaPagina(sim));
        }

        // O dia de quem está dentro (JSON: dia, hoje, amanha), guardado para ver sem conexão.
        @JavascriptInterface
        public void guardarDia(String json) {
            if (json == null || json.length() > 20000) return;
            preferencias.edit().putString("meuDia", json).putString("meuDiaDe", endereco).putLong("meuDiaEm", System.currentTimeMillis()).apply();
        }

        // O menu do app dentro do menu da página (true quando o menu dela aparece, false quando some).
        @JavascriptInterface
        public void menuNaPagina(final boolean sim) {
            runOnUiThread(new NoMenu(sim));
        }

        @JavascriptInterface
        public boolean telaInicial() {
            return ehTelaInicial();
        }

        // "recarregar", "tela-inicial", "modo", "trocar-casa", "avisos", "presenca" ou "bateria": as opções do menu do app.
        @JavascriptInterface
        public void acao(final String qual) {
            runOnUiThread(new AcaoDoMenu(String.valueOf(qual)));
        }

        // A página diz se alguém entrou (true) ou saiu (false): no celular pessoal, o Vigia ouve os avisos enquanto
        // houver login.
        @JavascriptInterface
        public void sessao(final boolean entrou) {
            preferencias.edit().putBoolean("logado", entrou).commit();
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Vigia.conferir(Principal.this);
                    if (entrou) pedirNotificacoes();
                }
            });
        }

        // Os avisos como notificação com o app fechado, e a presença pela conexão (só no celular pessoal).
        @JavascriptInterface
        public boolean avisos() {
            return preferencias.getBoolean("avisos", true);
        }

        @JavascriptInterface
        public boolean presenca() {
            return preferencias.getBoolean("presenca", true);
        }

        // O Android deixa mostrar as notificações do app (false: recusadas ou desligadas nas configurações).
        @JavascriptInterface
        public boolean notificacoes() {
            return notificacoesPermitidas();
        }

        // O app está livre da economia de bateria (os avisos não atrasam com o celular dormindo).
        @JavascriptInterface
        public boolean bateria() {
            return bateriaLivre();
        }
    }

    class ForaDaPagina implements Runnable {
        final boolean sim;
        ForaDaPagina(boolean sim) { this.sim = sim; }
        @Override
        public void run() {
            foraPelaPagina = sim;
            mostrarCortina(falhou);
        }
    }

    class NoMenu implements Runnable {
        final boolean sim;
        NoMenu(boolean sim) { this.sim = sim; }
        @Override
        public void run() {
            menuNaPagina = sim;
            mostrarBotao();
        }
    }

    class AcaoDoMenu implements Runnable {
        final String qual;
        AcaoDoMenu(String qual) { this.qual = qual; }
        @Override
        public void run() {
            if (qual.equals("recarregar")) {
                if (web != null) abrirPagina();
            } else if (qual.equals("tela-inicial")) {
                if (ehPainel()) trocarTelaInicial();
            } else if (qual.equals("modo")) {
                trocarModo();
            } else if (qual.equals("trocar-casa")) {
                mostrarConexao(null);
            } else if (qual.equals("bateria")) {
                pedirBateria(true);
            } else if (qual.equals("avisos") && preferencias.getBoolean("avisos", true) && !notificacoesPermitidas()) {
                // Ligados, mas o Android bloqueia: a pessoa libera nas configurações (o Android não pergunta de novo).
                abrirNotificacoes();
            } else if (qual.equals("avisos") || qual.equals("presenca")) {
                boolean ligar = !preferencias.getBoolean(qual, true);
                preferencias.edit().putBoolean(qual, ligar).commit();
                Vigia.conferir(Principal.this);
                if (ligar && qual.equals("avisos")) pedirNotificacoes();
            }
        }
    }

    /** Avisos e erros da página vão ao registro do Android (adb logcat -s SolarApp), para achar defeito no aparelho. */
    private static final class Console extends WebChromeClient {
        @Override
        public boolean onConsoleMessage(ConsoleMessage m) {
            ConsoleMessage.MessageLevel nivel = m.messageLevel();
            if (nivel == ConsoleMessage.MessageLevel.ERROR || nivel == ConsoleMessage.MessageLevel.WARNING) {
                Log.w("SolarApp", m.message() + " (" + m.sourceId() + ":" + m.lineNumber() + ")");
            }
            return true;
        }
    }
}
