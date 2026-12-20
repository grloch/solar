; Instalador do Solar (Windows): ganchos do electron-builder.
;
; As perguntas usam uma janela própria (build/solar-escolha.ps1), porque os botões do MessageBox do
; Windows não aceitam texto próprio. Sem PowerShell, cai no MessageBox comum.
;
; 1. Solar aberto: Repetir, Fechar e avançar ou Cancelar. "Fechar e avançar" pede ao Solar para fechar
;    (como o X, para ele desligar a casa) e, se em 30 s não fechou, encerra à força.
; 2. Já instalado: Reparar (mantém tudo), Instalar do zero (apaga a casa e os dados e começa de novo),
;    Desinstalar tudo (tira o Solar e apaga a casa e os dados) ou Cancelar.
;    Quem apaga a casa é o próprio Solar (Solar.exe --apagar-casa), porque só ele sabe onde ela roda
;    (este computador, WSL ou SSH). No "do zero", o pedido fica em %APPDATA%\Solar\pedido-do-instalador.txt
;    e o Solar atende ao abrir.
; 3. Desinstalar pelo Windows: pergunta se apaga a casa e os dados também.
;
; Sem rótulos nas macros que o electron-builder insere mais de uma vez na mesma seção.

; Abre a janela de escolha. Resultado em $R3: 10, 20, 30... (um por botão); 0 se não abriu.
!macro solarEscolha TITULO TEXTO BOTOES PADRAO
  InitPluginsDir
  File "/oname=$PLUGINSDIR\solar-escolha.ps1" "${BUILD_RESOURCES_DIR}\solar-escolha.ps1"
  ; nsExec abre o PowerShell sem a janela preta do console (o diálogo se mostra sozinho).
  nsExec::Exec '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$PLUGINSDIR\solar-escolha.ps1" -Titulo "${TITULO}" -Texto "${TEXTO}" -Botoes "${BOTOES}" -Padrao ${PADRAO}'
  Pop $R3
  ${If} $R3 == "error"
  ${OrIf} $R3 == "timeout"
    StrCpy $R3 0
  ${EndIf}
!macroend

; Fecha o Solar: pede (ele desliga a casa) e, se em 30 s não fechou, força.
!macro solarFecharAForca
  DetailPrint "Fechando o Solar (ele desliga a casa antes de sair)..."
  nsExec::Exec 'taskkill /IM Solar.exe'
  Pop $R2
  StrCpy $R1 0
  ${Do}
    Sleep 1000
    ${nsProcess::FindProcess} "Solar.exe" $R0
    ${If} $R0 != 0
      ${Break}
    ${EndIf}
    IntOp $R1 $R1 + 1
    ${If} $R1 >= 30
      DetailPrint "O Solar não fechou: encerrando à força."
      nsExec::Exec 'taskkill /F /T /IM Solar.exe'
      Pop $R2
      Sleep 2000
      ${Break}
    ${EndIf}
  ${Loop}
!macroend

; Solar aberto: Repetir, Fechar e avançar ou Cancelar.
!macro solarEsperarFechar
  ${Do}
    ${nsProcess::FindProcess} "Solar.exe" $R0
    ${If} $R0 != 0
      ${Break}
    ${EndIf}
    !insertmacro solarEscolha "Solar" "O Solar está aberto.\n\nFeche o Solar e clique em Repetir, ou clique em Fechar e avançar para o instalador fechar o Solar. Ele desliga a casa antes; se não fechar em 30 segundos, é encerrado à força." "Repetir|Fechar e avançar|Cancelar" 1
    ${If} $R3 == 0
      ; Sem a janela própria: Repetir = de novo, Ignorar = fechar e avançar, Anular = cancelar.
      MessageBox MB_ABORTRETRYIGNORE|MB_ICONEXCLAMATION "O Solar está aberto.$\r$\n$\r$\nRepetir: tentar de novo depois de fechar o Solar.$\r$\nIgnorar: fechar o Solar e avançar.$\r$\nAnular: cancelar." IDRETRY +3 IDIGNORE +5
      StrCpy $R3 30
      Goto +4
      StrCpy $R3 10
      Goto +2
      StrCpy $R3 20
    ${EndIf}
    ${If} $R3 == 20
      !insertmacro solarFecharAForca
      ${Break}
    ${ElseIf} $R3 != 10
      Quit
    ${EndIf}
  ${Loop}
!macroend

!macro customCheckAppRunning
  !insertmacro solarEsperarFechar
!macroend

!macro customInit
  ; Ao pedir administrador, o instalador abre uma segunda cópia de si mesmo (elevada), que roda este
  ; início de novo: as perguntas ficam só na primeira (a do usuário, com o %APPDATA% dele).
  !ifdef UAC_IsInnerInstance
    ${If} ${UAC_IsInnerInstance}
      Goto solar_fim
    ${EndIf}
  !endif

  ReadRegStr $R5 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${If} $R5 == ""
    ReadRegStr $R5 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${EndIf}
  ${If} $R5 != ""
  ${AndIf} ${FileExists} "$R5\Solar.exe"
    !insertmacro solarEscolha "Solar" "O Solar já está instalado neste computador. O que você quer fazer?\n\nReparar: reinstala o programa e reaplica a casa. Mantém a casa, os moradores e as chaves.\nInstalar do zero: apaga a casa e todos os dados e começa a instalação de novo.\nDesinstalar tudo: tira o Solar deste computador e apaga a casa e todos os dados." "Reparar|Instalar do zero|Desinstalar tudo|Cancelar" 0
    ${If} $R3 == 0
      MessageBox MB_YESNOCANCEL|MB_ICONQUESTION "O Solar já está instalado neste computador.$\r$\n$\r$\nSim: reparar (mantém a casa e os dados).$\r$\nNão: instalar do zero (apaga a casa e os dados).$\r$\nCancelar: sair sem mudar nada.$\r$\n$\r$\nPara desinstalar, use Configurações > Aplicativos." IDYES +3 IDNO +5
      StrCpy $R3 40
      Goto +4
      StrCpy $R3 10
      Goto +2
      StrCpy $R3 20
    ${EndIf}

    ${If} $R3 == 20
      MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "Tem certeza? Tudo da casa será apagado: a central e as configurações dela, os moradores, os segredos e as chaves. Não dá para desfazer." IDYES solar_zero_ok
      Quit
      solar_zero_ok:
      StrCpy $R2 "zero"
      Goto solar_gravar
    ${ElseIf} $R3 == 30
      MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "Desinstalar o Solar e apagar tudo? A casa (a central e as configurações dela), os moradores, os segredos e as chaves serão apagados. Não dá para desfazer." IDYES solar_tudo_ok
      Quit
      solar_tudo_ok:
      !insertmacro solarEsperarFechar
      DetailPrint "Apagando a casa..."
      ExecWait '"$R5\Solar.exe" --apagar-casa'
      ExecWait '"$R5\Uninstall Solar.exe" /S --ja-apagado _?=$R5'
      RMDir /r "$R5"
      SetShellVarContext current
      RMDir /r "$APPDATA\Solar"
      MessageBox MB_ICONINFORMATION "O Solar foi desinstalado e a casa foi apagada."
      Quit
    ${ElseIf} $R3 != 10
      Quit
    ${EndIf}
    StrCpy $R2 "reparar"

    solar_gravar:
    SetShellVarContext current
    CreateDirectory "$APPDATA\Solar"
    FileOpen $R4 "$APPDATA\Solar\pedido-do-instalador.txt" w
    FileWrite $R4 $R2
    FileClose $R4
  ${EndIf}
  !insertmacro solarEsperarFechar
  solar_fim:
!macroend

; Desinstalar pelo Windows: pergunta se apaga a casa e os dados. Não pergunta numa atualização (o
; instalador novo desinstala o antigo por baixo) nem quando o "Desinstalar tudo" do instalador já apagou.
!macro customUnInstall
  ${IfNot} ${isUpdated}
    ${GetParameters} $R0
    ClearErrors
    ${GetOptions} $R0 "--ja-apagado" $R1
    ${If} ${Errors}
      StrCpy $R2 0
      MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Apagar também a casa?$\r$\n$\r$\nSim: apaga a casa (a central e as configurações dela), os moradores, os segredos e as chaves. Não dá para desfazer.$\r$\nNão: tira só o programa; a casa e os dados continuam, para uma instalação futura." IDNO +2
      StrCpy $R2 1
      ${If} $R2 == 1
        DetailPrint "Apagando a casa..."
        ExecWait '"$INSTDIR\Solar.exe" --apagar-casa'
        SetShellVarContext current
        RMDir /r "$APPDATA\Solar"
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend
