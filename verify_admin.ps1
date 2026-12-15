$html = Get-Content "admin\index.html" -Raw
$scripts = [regex]::Matches($html, '(?s)<script type="module">(.*?)</script>')
$i = 1
foreach ($s in $scripts) {
  $js = $s.Groups[1].Value
  $tmp = [System.IO.Path]::GetTempFileName() + ".mjs"
  Set-Content $tmp $js -Encoding UTF8
  $r = node --check $tmp 2>&1
  if ($r) {
    Write-Host "Script $i ERROR: $r"
  } else {
    Write-Host "Script $i VALID"
  }
  Remove-Item $tmp -Force
  $i++
}
Write-Host "Done checking $($i-1) scripts"
