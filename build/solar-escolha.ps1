# Janela de escolha do instalador do Solar, com botões de texto próprio (o MessageBox do Windows só tem
# Sim/Não/Repetir...). Uso: -Titulo "..." -Texto "linha\nlinha" -Botoes "Um|Dois|Três" [-Padrao 0]
# Sai com 10 para o primeiro botão, 20 para o segundo, e assim por diante; fechar a janela = o último.
param([string]$Titulo = 'Solar', [string]$Texto = '', [string]$Botoes = 'OK', [int]$Padrao = 0)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$rotulos = $Botoes.Split('|')
$largBotao = 150
$largura = [Math]::Max(480, $rotulos.Count * ($largBotao + 10) + 26)

$f = New-Object System.Windows.Forms.Form
$f.Text = $Titulo
$f.FormBorderStyle = 'FixedDialog'
$f.MaximizeBox = $false
$f.MinimizeBox = $false
$f.StartPosition = 'CenterScreen'
$f.TopMost = $true
$f.Font = New-Object System.Drawing.Font('Segoe UI', 9.5)

$t = New-Object System.Windows.Forms.Label
$t.Text = $Texto.Replace('\n', "`r`n")
$t.Location = New-Object System.Drawing.Point(18, 16)
$t.MaximumSize = New-Object System.Drawing.Size(($largura - 36), 0)
$t.AutoSize = $true
$f.Controls.Add($t)
$topoBotoes = $t.PreferredHeight + 34
$f.ClientSize = New-Object System.Drawing.Size($largura, ($topoBotoes + 48))

$f.Tag = 10 * $rotulos.Count
for ($i = 0; $i -lt $rotulos.Count; $i++) {
  $b = New-Object System.Windows.Forms.Button
  $b.Text = $rotulos[$i]
  $b.Location = New-Object System.Drawing.Point((18 + $i * ($largBotao + 10)), $topoBotoes)
  $b.Size = New-Object System.Drawing.Size($largBotao, 32)
  $codigo = 10 * ($i + 1)
  $b.Add_Click({ $f.Tag = $codigo; $f.Close() }.GetNewClosure())
  $f.Controls.Add($b)
  if ($i -eq $Padrao) { $f.AcceptButton = $b; $f.ActiveControl = $b }
  if ($i -eq $rotulos.Count - 1) { $f.CancelButton = $b } # Esc = o último (Cancelar)
}

# O instalador abre o PowerShell escondido (sem a janela preta do console), e o Windows passa esse
# "escondido" para o diálogo: ao abrir, ele se mostra de novo, à força.
Add-Type -Namespace Solar -Name Janela -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);'
$f.Add_Shown({ [void][Solar.Janela]::ShowWindow($f.Handle, 5); $f.Activate() })
[void]$f.ShowDialog()
exit [int]$f.Tag
