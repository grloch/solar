package casa.solar.painel;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.net.http.SslCertificate;
import android.os.Bundle;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSession;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

// O HTTPS com o Solar da casa (src/main/painel.mjs, src/main/certificado.mjs). O certificado é do próprio Solar, que
// nenhuma autoridade assina: o app guarda a marca dele (o SHA-256) na primeira conexão com cada Solar (endereço e porta)
// e, daí em diante, só aceita essa. Escolher o Solar de novo na tela de conexão esquece a marca (o Solar foi
// reinstalado e tem outro certificado). O endereço guardado segue com http:// (é por ele que o app acha o Solar e
// confere o app novo); as telas, os avisos e as respostas vão pelo https:// quando o Solar diz que fala HTTPS.
public class Seguro {
    // Os Solar que disseram, em /api/casa, que falam HTTPS (Principal.casaEm).
    static final Set<String> SEGUROS = Collections.synchronizedSet(new HashSet<String>());

    static SharedPreferences preferencias(Context c) {
        return c.getSharedPreferences(Principal.PREFERENCIAS, Context.MODE_PRIVATE);
    }

    // O endereço das telas: o https:// do endereço guardado, se aquele Solar fala HTTPS.
    static String base(Context c, String endereco) {
        if (endereco == null) return null;
        return preferencias(c).getBoolean("seguro:" + endereco, false) ? endereco.replaceFirst("^http://", "https://") : endereco;
    }

    static boolean conhecido(Context c, String endereco) {
        return endereco != null && preferencias(c).contains("seguro:" + endereco);
    }

    // Um Solar que fala HTTPS nunca volta a ser tratado como um que não fala (alguém no meio poderia dizer que não).
    static void marcarSeguro(Context c, String endereco, boolean seguro) {
        if (seguro) preferencias(c).edit().putBoolean("seguro:" + endereco, true).commit();
    }

    // O Solar escolhido na tela de conexão: a marca do certificado dele recomeça.
    static void recomecar(Context c, String endereco) {
        Uri u = Uri.parse(endereco);
        preferencias(c).edit().remove(chave(u.getHost(), u.getPort())).commit();
        marcarSeguro(c, endereco, SEGUROS.contains(endereco));
    }

    static String chave(String host, int porta) {
        return "marca:" + host + ":" + porta;
    }

    static String marca(byte[] der) {
        try {
            byte[] r = MessageDigest.getInstance("SHA-256").digest(der);
            StringBuilder s = new StringBuilder();
            for (byte b : r) s.append(String.format("%02x", b & 0xff));
            return s.toString();
        } catch (Exception e) {
            return null;
        }
    }

    // O certificado é o do Solar? A primeira vez guarda a marca.
    static synchronized boolean confia(Context c, String host, int porta, byte[] der) {
        String m = der == null ? null : marca(der);
        if (m == null || host == null) return false;
        String k = chave(host, porta);
        String guardada = preferencias(c).getString(k, null);
        if (guardada == null) {
            preferencias(c).edit().putString(k, m).commit();
            return true;
        }
        return guardada.equals(m);
    }

    // O certificado que a página recebeu (o WebView pergunta em onReceivedSslError).
    static boolean confia(Context c, String url, SslCertificate cert) {
        if (url == null || cert == null) return false;
        Bundle b = SslCertificate.saveState(cert);
        byte[] der = b == null ? null : b.getByteArray("x509-certificate");
        Uri u = Uri.parse(url);
        int porta = u.getPort() > 0 ? u.getPort() : 443;
        return confia(c, u.getHost(), porta, der);
    }

    // Uma conexão com o Solar: pelo HTTPS, só com o certificado dele.
    static HttpURLConnection abrir(Context c, String url) throws IOException {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        if (con instanceof HttpsURLConnection) {
            URL u = new URL(url);
            HttpsURLConnection s = (HttpsURLConnection) con;
            s.setSSLSocketFactory(fabrica(c, u.getHost(), u.getPort() > 0 ? u.getPort() : 443));
            s.setHostnameVerifier(new QualquerNome()); // o certificado não traz o endereço; quem confere é a marca
        }
        return con;
    }

    static SSLSocketFactory fabrica(Context c, String host, int porta) throws IOException {
        try {
            SSLContext ctx = SSLContext.getInstance("TLS");
            ctx.init(null, new TrustManager[] {new SoDoSolar(c.getApplicationContext(), host, porta)}, null);
            return ctx.getSocketFactory();
        } catch (Exception e) {
            throw new IOException(e.getMessage());
        }
    }

    static class QualquerNome implements HostnameVerifier {
        @Override
        public boolean verify(String nome, SSLSession sessao) {
            return true;
        }
    }

    static class SoDoSolar implements X509TrustManager {
        final Context contexto;
        final String host;
        final int porta;

        SoDoSolar(Context contexto, String host, int porta) {
            this.contexto = contexto;
            this.host = host;
            this.porta = porta;
        }

        @Override
        public void checkServerTrusted(X509Certificate[] cadeia, String tipo) throws CertificateException {
            if (cadeia == null || cadeia.length == 0 || !confia(contexto, host, porta, cadeia[0].getEncoded())) throw new CertificateException("não é o certificado do Solar");
        }

        @Override
        public void checkClientTrusted(X509Certificate[] cadeia, String tipo) throws CertificateException {
            throw new CertificateException("sem cliente");
        }

        @Override
        public X509Certificate[] getAcceptedIssuers() {
            return new X509Certificate[0];
        }
    }
}
