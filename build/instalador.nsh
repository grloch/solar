; Instalador do Solar (Windows): ganchos do electron-builder.
;
; As perguntas usam uma janela própria (build/solar-escolha.ps1), porque os botões do MessageBox do
; Windows não aceitam texto próprio. Sem PowerShell, cai no MessageBox comum.
;
; 1. Solar aberto: Repetir, Fechar e avançar ou Cancelar. "Fechar e avançar" pede ao Solar para fechar
;    (Solar.exe --sair, como o Sair do ícone, para ele desligar a casa) e, se em 30 s não fechou, encerra à força.
; 2. Já instalado: Reparar (mantém tudo), Instalar do zero (apaga a casa e os dados e começa de novo),
;    Desinstalar tudo (tira o Solar e apaga a casa e os dados) ou Cancelar.
;    Quem apaga a casa é o próprio Solar (Solar.exe --apagar-casa), porque só ele sabe onde ela roda
;    (este computador, WSL ou SSH). No "do zero", o pedido fica em %APPDATA%\Solar\pedido-do-instalador.txt
;    e o Solar atende ao abrir.
; 3. Desinstalar pelo Windows: pergunta se apaga a casa e os dados também.
;
; Os textos saem no idioma do Windows (solarIdioma e solarT, abaixo).
;
; Sem rótulos nas macros que o electron-builder insere mais de uma vez na mesma seção.

; Os textos no idioma do Windows (inglês, português ou espanhol; os outros, inglês): solarIdioma põe "pt", "es" ou
; "en" em $R9, e solarT escolhe o texto do idioma numa variável.
!macro solarIdioma
  System::Call 'kernel32::GetUserDefaultUILanguage() i .R9'
  IntOp $R9 $R9 & 0x3FF
  ${If} $R9 = 22
    StrCpy $R9 "pt"
  ${ElseIf} $R9 = 10
    StrCpy $R9 "es"
  ${Else}
    StrCpy $R9 "en"
  ${EndIf}
!macroend
!macro solarT SAIDA PT EN ES
  StrCpy ${SAIDA} "${EN}"
  ${If} $R9 == "pt"
    StrCpy ${SAIDA} "${PT}"
  ${ElseIf} $R9 == "es"
    StrCpy ${SAIDA} "${ES}"
  ${EndIf}
!macroend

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
  !insertmacro solarIdioma
  !insertmacro solarT $R8 "Fechando o Solar (ele desliga a casa antes de sair)..." "Closing Solar (it turns the house off before quitting)..." "Cerrando Solar (apaga la casa antes de salir)..."
  DetailPrint $R8
  ; O X só esconde a janela (o Solar fica perto do relógio): o pedido de sair vai por uma segunda instância, que a
  ; primeira atende desligando a casa. O taskkill fica para as versões antigas, em que fechar a janela era sair.
  IfFileExists "$INSTDIR\Solar.exe" 0 +3
    nsExec::Exec '"$INSTDIR\Solar.exe" --sair'
    Pop $R2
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
      !insertmacro solarT $R8 "O Solar não fechou: encerrando à força." "Solar did not close: forcing it to quit." "Solar no se cerró: forzando el cierre."
      DetailPrint $R8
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
    !insertmacro solarIdioma
    !insertmacro solarT $R6 "O Solar está aberto.\n\nFeche o Solar e clique em Repetir, ou clique em Fechar e avançar para o instalador fechar o Solar. Ele desliga a casa antes; se não fechar em 30 segundos, é encerrado à força." "Solar is open.\n\nClose Solar and click Retry, or click Close and continue for the installer to close Solar. It turns the house off first; if it does not close in 30 seconds, it is forced to quit." "Solar está abierto.\n\nCierre Solar y haga clic en Reintentar, o haga clic en Cerrar y seguir para que el instalador cierre Solar. Primero apaga la casa; si no se cierra en 30 segundos, se fuerza el cierre."
    !insertmacro solarT $R7 "Repetir|Fechar e avançar|Cancelar" "Retry|Close and continue|Cancel" "Reintentar|Cerrar y seguir|Cancelar"
    !insertmacro solarEscolha "Solar" "$R6" "$R7" 1
    ${If} $R3 == 0
      ; Sem a janela própria: Repetir = de novo, Ignorar = fechar e avançar, Anular = cancelar.
      !insertmacro solarT $R6 "O Solar está aberto.$\r$\n$\r$\nRepetir: tentar de novo depois de fechar o Solar.$\r$\nIgnorar: fechar o Solar e avançar.$\r$\nAnular: cancelar." "Solar is open.$\r$\n$\r$\nRetry: try again after closing Solar.$\r$\nIgnore: close Solar and continue.$\r$\nAbort: cancel." "Solar está abierto.$\r$\n$\r$\nReintentar: probar de nuevo después de cerrar Solar.$\r$\nOmitir: cerrar Solar y seguir.$\r$\nAnular: cancelar."
      MessageBox MB_ABORTRETRYIGNORE|MB_ICONEXCLAMATION "$R6" IDRETRY +3 IDIGNORE +5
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
  ; A atualização automática (o Solar baixou a versão nova e roda o instalador com --updated /S, já fechado): sem
  ; perguntas. Sem isso, a pergunta de Reparar ficava sem resposta no modo silencioso e o instalador cancelava.
  ${If} ${isUpdated}
    Goto solar_fim
  ${EndIf}

  ReadRegStr $R5 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${If} $R5 == ""
    ReadRegStr $R5 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${EndIf}
  ${If} $R5 != ""
  ${AndIf} ${FileExists} "$R5\Solar.exe"
    !insertmacro solarIdioma
    !insertmacro solarT $R6 "O Solar já está instalado neste computador. O que você quer fazer?\n\nReparar: reinstala o programa e reaplica a casa. Mantém a casa, os moradores e as chaves.\nInstalar do zero: apaga a casa e todos os dados e começa a instalação de novo.\nDesinstalar tudo: tira o Solar deste computador e apaga a casa e todos os dados." "Solar is already installed on this computer. What do you want to do?\n\nRepair: reinstalls the program and reapplies the house. Keeps the house, the residents and the keys.\nInstall from scratch: erases the house and all data and starts the installation again.\nUninstall everything: removes Solar from this computer and erases the house and all data." "Solar ya está instalado en esta computadora. ¿Qué quiere hacer?\n\nReparar: reinstala el programa y vuelve a aplicar la casa. Mantiene la casa, los residentes y las claves.\nInstalar desde cero: borra la casa y todos los datos y empieza la instalación de nuevo.\nDesinstalar todo: quita Solar de esta computadora y borra la casa y todos los datos."
    !insertmacro solarT $R7 "Reparar|Instalar do zero|Desinstalar tudo|Cancelar" "Repair|Install from scratch|Uninstall everything|Cancel" "Reparar|Instalar desde cero|Desinstalar todo|Cancelar"
    !insertmacro solarEscolha "Solar" "$R6" "$R7" 0
    ${If} $R3 == 0
      !insertmacro solarT $R6 "O Solar já está instalado neste computador.$\r$\n$\r$\nSim: reparar (mantém a casa e os dados).$\r$\nNão: instalar do zero (apaga a casa e os dados).$\r$\nCancelar: sair sem mudar nada.$\r$\n$\r$\nPara desinstalar, use Configurações > Aplicativos." "Solar is already installed on this computer.$\r$\n$\r$\nYes: repair (keeps the house and the data).$\r$\nNo: install from scratch (erases the house and the data).$\r$\nCancel: quit without changing anything.$\r$\n$\r$\nTo uninstall, use Settings > Apps." "Solar ya está instalado en esta computadora.$\r$\n$\r$\nSí: reparar (mantiene la casa y los datos).$\r$\nNo: instalar desde cero (borra la casa y los datos).$\r$\nCancelar: salir sin cambiar nada.$\r$\n$\r$\nPara desinstalar, use Configuración > Aplicaciones."
      MessageBox MB_YESNOCANCEL|MB_ICONQUESTION "$R6" IDYES +3 IDNO +5
      StrCpy $R3 40
      Goto +4
      StrCpy $R3 10
      Goto +2
      StrCpy $R3 20
    ${EndIf}

    ${If} $R3 == 20
      !insertmacro solarT $R6 "Tem certeza? Tudo da casa será apagado: a central e as configurações dela, os moradores, os segredos e as chaves. Não dá para desfazer." "Are you sure? Everything in the house will be erased: the hub and its settings, the residents, the secrets and the keys. This cannot be undone." "¿Está seguro? Todo lo de la casa se borrará: la central y su configuración, los residentes, los secretos y las claves. No se puede deshacer."
      MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "$R6" IDYES solar_zero_ok
      Quit
      solar_zero_ok:
      StrCpy $R2 "zero"
      Goto solar_gravar
    ${ElseIf} $R3 == 30
      !insertmacro solarT $R6 "Desinstalar o Solar e apagar tudo? A casa (a central e as configurações dela), os moradores, os segredos e as chaves serão apagados. Não dá para desfazer." "Uninstall Solar and erase everything? The house (the hub and its settings), the residents, the secrets and the keys will be erased. This cannot be undone." "¿Desinstalar Solar y borrar todo? La casa (la central y su configuración), los residentes, los secretos y las claves se borrarán. No se puede deshacer."
      MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "$R6" IDYES solar_tudo_ok
      Quit
      solar_tudo_ok:
      !insertmacro solarEsperarFechar
      !insertmacro solarT $R6 "Apagando a casa..." "Erasing the house..." "Borrando la casa..."
      DetailPrint $R6
      ExecWait '"$R5\Solar.exe" --apagar-casa'
      ExecWait '"$R5\Uninstall Solar.exe" /S --ja-apagado _?=$R5'
      RMDir /r "$R5"
      SetShellVarContext current
      RMDir /r "$APPDATA\Solar"
      !insertmacro solarT $R6 "O Solar foi desinstalado e a casa foi apagada." "Solar was uninstalled and the house was erased." "Solar se desinstaló y la casa se borró."
      MessageBox MB_ICONINFORMATION "$R6"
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
      !insertmacro solarIdioma
      !insertmacro solarT $R6 "Apagar também a casa?$\r$\n$\r$\nSim: apaga a casa (a central e as configurações dela), os moradores, os segredos e as chaves. Não dá para desfazer.$\r$\nNão: tira só o programa; a casa e os dados continuam, para uma instalação futura." "Also erase the house?$\r$\n$\r$\nYes: erases the house (the hub and its settings), the residents, the secrets and the keys. This cannot be undone.$\r$\nNo: removes only the program; the house and the data stay, for a future installation." "¿Borrar también la casa?$\r$\n$\r$\nSí: borra la casa (la central y su configuración), los residentes, los secretos y las claves. No se puede deshacer.$\r$\nNo: quita solo el programa; la casa y los datos se quedan, para una instalación futura."
      MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$R6" IDNO +2
      StrCpy $R2 1
      ${If} $R2 == 1
        !insertmacro solarT $R6 "Apagando a casa..." "Erasing the house..." "Borrando la casa..."
        DetailPrint $R6
        ExecWait '"$INSTDIR\Solar.exe" --apagar-casa'
        SetShellVarContext current
        RMDir /r "$APPDATA\Solar"
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend
