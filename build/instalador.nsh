; Instalador do Solar (Windows): ganchos do electron-builder.
; 1. Solar aberto: pede para fechar (pelo próprio Solar, que desliga a casa antes de sair; matar o
;    processo deixaria os contêineres rodando).
; 2. Já instalado: reparar (mantém a casa e os dados) ou instalar do zero (apaga tudo). Quem apaga a
;    casa é o próprio Solar ao abrir, porque só ele sabe onde ela roda (este computador, WSL ou SSH):
;    o instalador deixa o pedido em %APPDATA%\Solar\pedido-do-instalador.txt.

; Sem rótulos: o electron-builder insere a checagem mais de uma vez na mesma seção.
!macro solarEsperarFechar
  ${Do}
    ${nsProcess::FindProcess} "Solar.exe" $R0
    ${If} $R0 != 0
      ${Break}
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "O Solar está aberto.$\r$\n$\r$\nFeche o Solar (o X da janela ou Sair, na bandeja). Ele desliga a casa antes de fechar.$\r$\n$\r$\nDepois clique em Repetir." IDRETRY +2
    Quit
  ${Loop}
!macroend

!macro customCheckAppRunning
  !insertmacro solarEsperarFechar
!macroend

!macro customInit
  ; Ao pedir administrador, o instalador abre uma segunda cópia de si mesmo (elevada), que roda este
  ; início de novo: a pergunta e o pedido ficam só na primeira (que é a do usuário, com o %APPDATA% dele).
  !ifdef UAC_IsInnerInstance
    ${If} ${UAC_IsInnerInstance}
      Goto solar_fim
    ${EndIf}
  !endif
  !insertmacro solarEsperarFechar

  ReadRegStr $R1 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${If} $R1 == ""
    ReadRegStr $R1 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${EndIf}
  ${If} $R1 != ""
  ${AndIf} ${FileExists} "$R1\Solar.exe"
    MessageBox MB_YESNOCANCEL|MB_ICONQUESTION "O Solar já está instalado neste computador.$\r$\n$\r$\nSim: reparar a instalação. Mantém a casa, os moradores e as chaves; reinstala o programa e reaplica a casa.$\r$\n$\r$\nNão: instalar do zero. Apaga a casa (Home Assistant, moradores, chaves e todos os dados) e começa a instalação de novo.$\r$\n$\r$\nCancelar: sair sem mudar nada." IDYES solar_reparar IDNO solar_zero
    Quit
    solar_zero:
      MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "Tem certeza? Tudo da casa será apagado: o Home Assistant e as configurações dele, os moradores, os segredos e as chaves. Não dá para desfazer." IDYES solar_zero_ok
      Quit
    solar_zero_ok:
      StrCpy $R2 "zero"
      Goto solar_gravar
    solar_reparar:
      StrCpy $R2 "reparar"
    solar_gravar:
      SetShellVarContext current
      CreateDirectory "$APPDATA\Solar"
      FileOpen $R3 "$APPDATA\Solar\pedido-do-instalador.txt" w
      FileWrite $R3 $R2
      FileClose $R3
  ${EndIf}
  solar_fim:
!macroend
