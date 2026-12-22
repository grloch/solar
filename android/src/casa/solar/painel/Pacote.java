package casa.solar.painel;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

// O APK da versão nova, baixado do Solar da casa, para o instalador do Android ler (content://casa.solar.painel.pacote/solar.apk).
// Do Android 7 em diante o instalador não aceita mais o caminho do arquivo (file://); antes dele, o app usa o caminho
// mesmo (o instalador antigo não lê content://). Só esse arquivo, só leitura, e só para quem o app deu a permissão.
public class Pacote extends ContentProvider {
    static final String ARQUIVO = "solar.apk";

    static File arquivo(android.content.Context contexto) {
        return new File(new File(contexto.getCacheDir(), "atualizar"), ARQUIVO);
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    File alvo(Uri uri) throws FileNotFoundException {
        if (!ARQUIVO.equals(uri.getLastPathSegment())) throw new FileNotFoundException();
        File f = arquivo(getContext());
        if (!f.isFile()) throw new FileNotFoundException();
        return f;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String modo) throws FileNotFoundException {
        return ParcelFileDescriptor.open(alvo(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    // O nome e o tamanho, que alguns instaladores pedem antes de abrir.
    @Override
    public Cursor query(Uri uri, String[] colunas, String selecao, String[] argumentos, String ordem) {
        File f;
        try {
            f = alvo(uri);
        } catch (FileNotFoundException e) {
            return null;
        }
        MatrixCursor c = new MatrixCursor(new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE });
        c.addRow(new Object[] { ARQUIVO, f.length() });
        return c;
    }

    @Override
    public String getType(Uri uri) {
        return Principal.APK;
    }

    @Override
    public Uri insert(Uri uri, ContentValues valores) {
        throw new UnsupportedOperationException();
    }

    @Override
    public int delete(Uri uri, String selecao, String[] argumentos) {
        throw new UnsupportedOperationException();
    }

    @Override
    public int update(Uri uri, ContentValues valores, String selecao, String[] argumentos) {
        throw new UnsupportedOperationException();
    }
}
