package casa.solar.painel;

import android.content.Context;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.Locale;

// Os textos do app no idioma de quem usa: o que a pessoa escolheu em Meu perfil (a página conta pela ponte SolarApp e
// fica guardado) ou, sem escolha, o do aparelho; inglês se não for um dos três. O dicionário é o mesmo das telas
// (src/main/idiomas/textos.json, que o scripts/android.mjs põe no APK); a chave é o texto em português, e as variáveis
// vão entre chaves: T.t("Respondido: {opcao}.", "opcao", rotulo).
final class T {
    private static JSONObject textos;
    private static String idioma;
    private static Context app;

    private T() {
    }

    static synchronized void iniciar(Context contexto) {
        if (app != null) return;
        app = contexto.getApplicationContext();
        try (InputStream in = app.getAssets().open("textos.json")) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] b = new byte[16384];
            for (int n; (n = in.read(b)) > 0; ) bytes.write(b, 0, n);
            textos = new JSONObject(bytes.toString("UTF-8"));
        } catch (Exception e) {
            textos = new JSONObject(); // sem o dicionário: português
        }
        idioma = decidir(app.getSharedPreferences("solar", Context.MODE_PRIVATE).getString("idioma", ""));
    }

    // O idioma da página (o de quem entrou). Vazio: o do aparelho.
    static void usar(Context contexto, String escolhido) {
        iniciar(contexto);
        app.getSharedPreferences("solar", Context.MODE_PRIVATE).edit().putString("idioma", escolhido == null ? "" : escolhido).apply();
        idioma = decidir(escolhido);
    }

    private static String decidir(String escolhido) {
        for (String p : new String[] {escolhido, Locale.getDefault().getLanguage()}) {
            String curto = p == null ? "" : p.toLowerCase(Locale.ROOT);
            if (curto.length() >= 2) curto = curto.substring(0, 2);
            if (curto.equals("en") || curto.equals("pt") || curto.equals("es")) return curto;
        }
        return "en";
    }

    // t(frase, "nome", valor, ...): a frase no idioma, com as variáveis trocadas.
    static String t(String texto, Object... vars) {
        String s = traduzido(texto);
        for (int i = 0; i + 1 < vars.length; i += 2) s = s.replace("{" + vars[i] + "}", String.valueOf(vars[i + 1]));
        return s;
    }

    // Um texto que chegou pronto (um aviso da casa): se for uma frase do dicionário, no idioma; senão, como veio.
    static String pronto(String texto) {
        return traduzido(texto);
    }

    private static String traduzido(String texto) {
        if (textos == null || idioma == null || idioma.equals("pt")) return texto;
        JSONObject d = textos.optJSONObject(texto);
        String s = d == null ? "" : d.optString(idioma, "");
        return s.isEmpty() ? texto : s;
    }
}
