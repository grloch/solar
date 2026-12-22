// Espectro do som que sai no computador da casa, para o visualizador do Spotify no celular.
// Captura em "loopback" do WASAPI (o que vai para as caixas, sem microfone e sem mexer no
// Spotify), calcula a FFT e escreve no stdout, 30 vezes por segundo, uma linha com 32
// faixas de 50 Hz a 16 kHz (escala logarítmica), cada uma um byte em hexadecimal (64
// caracteres): o nível em dB de -100 (00) a 0 (ff), já com +3 dB por oitava acima de
// 1 kHz (e -3 abaixo), para os agudos não sumirem. O ganho automático fica no painel.
// Sem som saindo, escreve zeros.
//
// Compilado pelo próprio PowerShell (Add-Type), sem instalar nada; o computador.mjs sobe este
// processo só enquanto um celular está com o visualizador aberto. Sai com código != 0 se o
// aparelho de som mudar (fone plugado, etc.): o Solar sobe de novo.
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

public static class Espectro
{
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class MMDeviceEnumeratorCom { }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
    }

    [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioClient
    {
        [PreserveSig] int Initialize(int shareMode, int streamFlags, long bufferDuration, long periodicity, IntPtr format, IntPtr sessionGuid);
        [PreserveSig] int GetBufferSize(out uint frames);
        [PreserveSig] int GetStreamLatency(out long latency);
        [PreserveSig] int GetCurrentPadding(out uint padding);
        [PreserveSig] int IsFormatSupported(int shareMode, IntPtr format, out IntPtr closest);
        [PreserveSig] int GetMixFormat(out IntPtr format);
        [PreserveSig] int GetDevicePeriod(out long defaultPeriod, out long minimumPeriod);
        [PreserveSig] int Start();
        [PreserveSig] int Stop();
        [PreserveSig] int Reset();
        [PreserveSig] int SetEventHandle(IntPtr handle);
        [PreserveSig] int GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object service);
    }

    [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioCaptureClient
    {
        [PreserveSig] int GetBuffer(out IntPtr data, out uint frames, out uint flags, out ulong devicePosition, out ulong qpcPosition);
        [PreserveSig] int ReleaseBuffer(uint frames);
        [PreserveSig] int GetNextPacketSize(out uint frames);
    }

    const int N = 2048;          // janela da FFT (~43 ms a 48 kHz)
    const int FAIXAS = 32;
    const double DB_MIN = -100;  // 00
    const double DB_FAIXA = 100; // ff = 0 dB

    static void Ok(int hr, string onde)
    {
        if (hr < 0) throw new Exception(onde + ": 0x" + hr.ToString("X8"));
    }

    public static void Rodar()
    {
        var enumerador = (IMMDeviceEnumerator)new MMDeviceEnumeratorCom();
        IMMDevice aparelho;
        Ok(enumerador.GetDefaultAudioEndpoint(0 /* render */, 1 /* multimedia */, out aparelho), "aparelho padrão");
        Guid iidCliente = typeof(IAudioClient).GUID;
        object o;
        Ok(aparelho.Activate(ref iidCliente, 23 /* CLSCTX_ALL */, IntPtr.Zero, out o), "Activate");
        var cliente = (IAudioClient)o;

        IntPtr formato;
        Ok(cliente.GetMixFormat(out formato), "GetMixFormat");
        int tag = Marshal.ReadInt16(formato, 0) & 0xffff;
        int canais = Marshal.ReadInt16(formato, 2);
        int taxa = Marshal.ReadInt32(formato, 4);
        int bloco = Marshal.ReadInt16(formato, 12);
        int bits = Marshal.ReadInt16(formato, 14);
        bool flutuante = tag == 3 || (tag == 0xFFFE && Marshal.ReadInt32(formato, 24) == 3);
        if (!(flutuante && bits == 32) && bits != 16) throw new Exception("formato não suportado: tag " + tag + ", " + bits + " bits");

        // AUDCLNT_STREAMFLAGS_LOOPBACK; buffer de 1 s.
        Ok(cliente.Initialize(0, 0x00020000, 10000000, 0, formato, IntPtr.Zero), "Initialize");
        Guid iidCaptura = typeof(IAudioCaptureClient).GUID;
        Ok(cliente.GetService(ref iidCaptura, out o), "GetService");
        var captura = (IAudioCaptureClient)o;
        Ok(cliente.Start(), "Start");
        Console.Error.WriteLine("capturando: " + taxa + " Hz, " + canais + " canais, " + bits + " bits" + (flutuante ? " float" : ""));

        // Faixas: bordas logarítmicas de 50 Hz a 16 kHz, em índices da FFT.
        var de = new int[FAIXAS];
        var ate = new int[FAIXAS];
        var inclina = new double[FAIXAS];
        for (int f = 0; f < FAIXAS; f++)
        {
            double f0 = 50 * Math.Pow(16000.0 / 50, (double)f / FAIXAS);
            double f1 = 50 * Math.Pow(16000.0 / 50, (double)(f + 1) / FAIXAS);
            inclina[f] = 3 * Math.Log(Math.Sqrt(f0 * f1) / 1000, 2);
            de[f] = Math.Max(1, (int)Math.Floor(f0 * N / taxa));
            ate[f] = Math.Max(de[f], (int)Math.Ceiling(f1 * N / taxa) - 1);
        }

        var janela = new double[N];
        double somaJanela = 0;
        for (int i = 0; i < N; i++) { janela[i] = 0.5 - 0.5 * Math.Cos(2 * Math.PI * i / (N - 1)); somaJanela += janela[i]; }

        var anel = new float[N];   // últimos N quadros (mono)
        int pos = 0;
        var re = new double[N];
        var im = new double[N];
        var saida = new char[FAIXAS * 2];
        const string HEX = "0123456789abcdef";
        var relogio = Stopwatch.StartNew();
        long ultimoPacote = 0, proximaLinha = 0;
        var amostras = new byte[0];

        for (;;)
        {
            uint tamanho;
            Ok(captura.GetNextPacketSize(out tamanho), "GetNextPacketSize");
            while (tamanho > 0)
            {
                IntPtr dados; uint quadros, flags; ulong p1, p2;
                Ok(captura.GetBuffer(out dados, out quadros, out flags, out p1, out p2), "GetBuffer");
                int bytes = (int)quadros * bloco;
                if (amostras.Length < bytes) amostras = new byte[bytes];
                bool silencio = (flags & 2) != 0;
                if (!silencio) Marshal.Copy(dados, amostras, 0, bytes);
                for (int q = 0; q < quadros; q++)
                {
                    float soma = 0;
                    if (!silencio)
                        for (int c = 0; c < canais; c++)
                            soma += flutuante
                                ? BitConverter.ToSingle(amostras, q * bloco + c * 4)
                                : BitConverter.ToInt16(amostras, q * bloco + c * 2) / 32768f;
                    anel[pos] = soma / canais;
                    pos = (pos + 1) % N;
                }
                Ok(captura.ReleaseBuffer(quadros), "ReleaseBuffer");
                ultimoPacote = relogio.ElapsedMilliseconds;
                Ok(captura.GetNextPacketSize(out tamanho), "GetNextPacketSize");
            }

            long agora = relogio.ElapsedMilliseconds;
            if (agora >= proximaLinha)
            {
                proximaLinha = agora + 33;
                // Sem pacote há 150 ms: nada tocando (o loopback não entrega silêncio).
                bool parado = agora - ultimoPacote > 150;
                if (parado) Array.Clear(anel, 0, N);
                for (int i = 0; i < N; i++) { re[i] = anel[(pos + i) % N] * janela[i]; im[i] = 0; }
                Fft(re, im);
                for (int f = 0; f < FAIXAS; f++)
                {
                    double maior = 0;
                    for (int k = de[f]; k <= ate[f]; k++)
                    {
                        double m = Math.Sqrt(re[k] * re[k] + im[k] * im[k]);
                        if (m > maior) maior = m;
                    }
                    double amp = maior * 2 / somaJanela;
                    double db = 20 * Math.Log10(amp + 1e-9) + inclina[f];
                    int v = (int)Math.Round(Math.Max(0, Math.Min(1, (db - DB_MIN) / DB_FAIXA)) * 255);
                    saida[f * 2] = HEX[v >> 4];
                    saida[f * 2 + 1] = HEX[v & 15];
                }
                Console.Out.WriteLine(saida);
                Console.Out.Flush();
            }
            Thread.Sleep(8);
        }
    }

    // FFT complexa iterativa (radix 2), no lugar.
    static void Fft(double[] re, double[] im)
    {
        int n = re.Length;
        for (int i = 1, j = 0; i < n; i++)
        {
            int bit = n >> 1;
            for (; (j & bit) != 0; bit >>= 1) j ^= bit;
            j ^= bit;
            if (i < j) { double t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
        }
        for (int len = 2; len <= n; len <<= 1)
        {
            double ang = -2 * Math.PI / len;
            double wr = Math.Cos(ang), wi = Math.Sin(ang);
            for (int i = 0; i < n; i += len)
            {
                double cr = 1, ci = 0;
                for (int k = 0; k < len / 2; k++)
                {
                    int a = i + k, b = i + k + len / 2;
                    double tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
                    re[b] = re[a] - tr; im[b] = im[a] - ti;
                    re[a] += tr; im[a] += ti;
                    double ncr = cr * wr - ci * wi;
                    ci = cr * wi + ci * wr;
                    cr = ncr;
                }
            }
        }
    }
}
