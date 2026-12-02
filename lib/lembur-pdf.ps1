param([string]$Folder)
$ErrorActionPreference = 'Stop'
$word = $null
$stage = 'Memulai Microsoft Word'
$log = Join-Path $Folder 'conversion.log'
function Stage([string]$text) {
  $script:stage = $text
  Add-Content -LiteralPath $log -Value "$(Get-Date -Format o) $text" -Encoding UTF8
}
try {
  Stage 'Memulai Microsoft Word'
  $word = New-Object -ComObject Word.Application
  $word.Visible = $true
  $word.DisplayAlerts = 0
  # Only generated local DOCX files are opened; templates contain no macros.
  foreach ($name in @('harian', 'rekap')) {
    $doc = $null
    try {
      Stage "Membuka $name.docx"
      $inputFile = Join-Path $Folder "$name.docx"
      $doc = $word.Documents.OpenNoRepairDialog($inputFile, $false, $true, $false)
      Stage "Menghitung halaman $name.docx"
      $pages = $doc.ComputeStatistics(2)
      Stage "Mengekspor $name.pdf ($pages halaman)"
      $tempPdf = Join-Path $env:LOCALAPPDATA "Temp\opencode\lembur-$([Guid]::NewGuid().ToString()).pdf"
      [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($tempPdf)) | Out-Null
      $doc.ExportAsFixedFormat([string]$tempPdf, 17)
      Stage "Menyalin $name.pdf ke folder laporan"
      [IO.File]::Copy($tempPdf, (Join-Path $Folder "$name.pdf"), $false)
      [IO.File]::Delete($tempPdf)
      Stage "Selesai $name.pdf"
    } finally { if ($null -ne $doc) { $doc.Close(0) } }
  }
} catch {
  Stage "GAGAL: $stage : $($_.Exception.Message)"
  [Console]::Error.WriteLine($_.Exception.Message)
  throw
} finally { if ($null -ne $word) { $word.Quit() } }
