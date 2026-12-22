// Gera o app do Android (android/) sem Gradle: só as ferramentas do SDK (aapt2, javac, d8, zipalign, apksigner).
// Uso: node scripts/android.mjs  ->  dist-android/solar-<versão>.apk
//
// Precisa do SDK do Android (ANDROID_HOME, ANDROID_SDK_ROOT ou a pasta padrão) com uma plataforma (android-34 ou outra)
// e as build-tools 35 ou mais novas, e do Java (javac). O app roda do Android 5 (API 21) em diante.
//
// Assinatura: a mesma chave em toda versão, senão o Android recusa a atualização. Fica fora do git:
// SOLAR_ANDROID_CHAVE (o arquivo .jks) e SOLAR_ANDROID_SENHA, ou ~/.solar/android.jks com a senha em
// ~/.solar/android.senha (criados na primeira vez).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ANDROID = path.join(RAIZ, 'android');
const SAIDA = path.join(RAIZ, 'dist-android');
const TEMP = path.join(SAIDA, 'obra');
const API_MINIMA = 21;
const API_ALVO = 34;
const WIN = process.platform === 'win32';

const pacote = JSON.parse(fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8'));
const [ma, mi, pa] = pacote.version.split('.').map((n) => Number.parseInt(n, 10) || 0);
const VERSAO = pacote.version;
const CODIGO = ma * 10000 + mi * 100 + pa; // 0.1.14 -> 114

function sdk() {
  const opcoes = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, WIN ? path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk') : path.join(os.homedir(), 'Android', 'Sdk')];
  const achado = opcoes.find((p) => p && fs.existsSync(path.join(p, 'build-tools')));
  if (!achado) throw new Error('Não achei o SDK do Android (ANDROID_HOME).');
  return achado;
}
const ultima = (pasta, filtro = () => true) =>
  fs.readdirSync(pasta).filter(filtro).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1);

const SDK = sdk();
// As build-tools 35 em diante: o d8 da 34 quebra nas classes anônimas que o javac do JDK 21 gera.
const versaoBT = ultima(path.join(SDK, 'build-tools'), (n) => Number.parseInt(n, 10) >= 35);
if (!versaoBT) throw new Error('Faltam as build-tools 35 ou mais novas (sdkmanager "build-tools;36.0.0").');
const FERRAMENTAS = path.join(SDK, 'build-tools', versaoBT);
const PLATAFORMA = path.join(SDK, 'platforms', fs.existsSync(path.join(SDK, 'platforms', `android-${API_ALVO}`)) ? `android-${API_ALVO}` : ultima(path.join(SDK, 'platforms'), (n) => /^android-\d+$/.test(n)));
const ANDROID_JAR = path.join(PLATAFORMA, 'android.jar');
const ferramenta = (nome) => path.join(FERRAMENTAS, WIN ? (['d8', 'apksigner'].includes(nome) ? `${nome}.bat` : `${nome}.exe`) : nome);

// jar e keytool vêm da pasta do JDK (no Windows, o PATH costuma ter só java e javac).
const JAVA_HOME = (() => {
  if (process.env.JAVA_HOME) return process.env.JAVA_HOME;
  const r = spawnSync('java', ['-XshowSettings:properties', '-version'], { encoding: 'utf8' });
  return /java\.home = (.+)/.exec(`${r.stderr}${r.stdout}`)?.[1]?.trim() || '';
})();
const jdk = (nome) => {
  const p = path.join(JAVA_HOME, 'bin', WIN ? `${nome}.exe` : nome);
  return fs.existsSync(p) ? p : nome;
};

function rodar(cmd, args) {
  // Os .bat do Windows só rodam pelo shell; os argumentos daqui não têm espaço nem aspas de fora.
  const bat = cmd.endsWith('.bat');
  execFileSync(bat ? `"${cmd}"` : cmd, bat ? args.map((a) => (/[\s&()]/.test(a) ? `"${a}"` : a)) : args, { stdio: 'inherit', shell: bat });
}
const arquivosDe = (pasta, ext) =>
  fs.readdirSync(pasta, { recursive: true }).map(String).filter((f) => f.endsWith(ext)).map((f) => path.join(pasta, f));

function chave() {
  if (process.env.SOLAR_ANDROID_CHAVE) {
    if (!process.env.SOLAR_ANDROID_SENHA) throw new Error('Falta SOLAR_ANDROID_SENHA.');
    return { arquivo: process.env.SOLAR_ANDROID_CHAVE, senha: process.env.SOLAR_ANDROID_SENHA };
  }
  // Na Action, nunca uma chave nova: o APK assinado com outra chave não atualiza o app instalado.
  if (process.env.CI) throw new Error('Falta a chave de assinatura (SOLAR_ANDROID_CHAVE e SOLAR_ANDROID_SENHA).');
  const pasta = path.join(os.homedir(), '.solar');
  const arquivo = path.join(pasta, 'android.jks');
  const arqSenha = path.join(pasta, 'android.senha');
  if (!fs.existsSync(arquivo)) {
    fs.mkdirSync(pasta, { recursive: true });
    const senha = crypto.randomBytes(18).toString('base64url');
    fs.writeFileSync(arqSenha, senha, { mode: 0o600 });
    execFileSync(jdk('keytool'), ['-genkeypair', '-keystore', arquivo, '-storetype', 'JKS', '-alias', 'solar', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-storepass', senha, '-keypass', senha, '-dname', 'CN=Solar'], { stdio: 'ignore' });
    console.log(`Chave nova do app em ${arquivo} (guarde: sem ela, o app instalado não aceita atualização).`);
  }
  return { arquivo, senha: fs.readFileSync(arqSenha, 'utf8').trim() };
}

fs.rmSync(TEMP, { recursive: true, force: true });
for (const p of ['res', 'gen', 'classes', 'dex']) fs.mkdirSync(path.join(TEMP, p), { recursive: true });

console.log(`Solar ${VERSAO} (${CODIGO}) para Android ${API_MINIMA}+, com ${path.basename(PLATAFORMA)} e build-tools ${path.basename(FERRAMENTAS)}`);

// 1. Recursos: compilar e ligar ao manifesto (gera o R.java e o APK sem código).
// O dicionário dos idiomas (o mesmo das telas), para o menu e as notificações do app (T.java).
fs.mkdirSync(path.join(TEMP, 'assets'), { recursive: true });
fs.copyFileSync(path.join(RAIZ, 'src', 'main', 'idiomas', 'textos.json'), path.join(TEMP, 'assets', 'textos.json'));
const recursos = path.join(TEMP, 'res.zip');
rodar(ferramenta('aapt2'), ['compile', '--dir', path.join(ANDROID, 'res'), '-o', recursos]);
const semCodigo = path.join(TEMP, 'sem-codigo.apk');
rodar(ferramenta('aapt2'), ['link', '-o', semCodigo, '-I', ANDROID_JAR, '--manifest', path.join(ANDROID, 'AndroidManifest.xml'), '--java', path.join(TEMP, 'gen'), '-A', path.join(TEMP, 'assets'),
  '--min-sdk-version', String(API_MINIMA), '--target-sdk-version', String(API_ALVO), '--version-code', String(CODIGO), '--version-name', VERSAO, recursos]);

// 2. Código: Java 8 (o que o Android 5 entende, depois do d8).
rodar(jdk('javac'), ['--release', '8', '-Xlint:-options', '-encoding', 'UTF-8', '-classpath', ANDROID_JAR, '-d', path.join(TEMP, 'classes'),
  ...arquivosDe(path.join(ANDROID, 'src'), '.java'), ...arquivosDe(path.join(TEMP, 'gen'), '.java')]);
// As classes vão num .jar: passadas uma a uma, o d8 quebra nas de dentro de outra (Principal$1.class).
const classes = path.join(TEMP, 'classes.jar');
execFileSync(jdk('jar'), ['-cfM', classes, '-C', path.join(TEMP, 'classes'), '.'], { stdio: 'inherit' });
rodar(ferramenta('d8'), ['--release', '--min-api', String(API_MINIMA), '--lib', ANDROID_JAR, '--output', path.join(TEMP, 'dex'), classes]);

// 3. O classes.dex dentro do APK, alinhado e assinado.
fs.copyFileSync(semCodigo, path.join(TEMP, 'com-codigo.apk'));
execFileSync(jdk('jar'), ['-uf0M', path.join(TEMP, 'com-codigo.apk'), '-C', path.join(TEMP, 'dex'), 'classes.dex'], { stdio: 'inherit' });
const alinhado = path.join(TEMP, 'alinhado.apk');
rodar(ferramenta('zipalign'), ['-f', '-p', '4', path.join(TEMP, 'com-codigo.apk'), alinhado]);
const final = path.join(SAIDA, `solar-${VERSAO}.apk`);
const { arquivo, senha } = chave();
process.env.SOLAR_SENHA_ASSINAR = senha; // pelo ambiente, para a senha não aparecer na linha de comando
rodar(ferramenta('apksigner'), ['sign', '--ks', arquivo, '--ks-key-alias', 'solar', '--ks-pass', 'env:SOLAR_SENHA_ASSINAR', '--min-sdk-version', String(API_MINIMA), '--out', final, alinhado]);
fs.rmSync(TEMP, { recursive: true, force: true });
console.log(`Pronto: ${path.relative(RAIZ, final)}`);
