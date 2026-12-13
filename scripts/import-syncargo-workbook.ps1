param(
  [Parameter(Mandatory = $true)][string]$Workbook,
  [string]$ProjectRoot = (Get-Location).Path
)

$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.IO.Compression.FileSystem
$syncargoXlsx = (Resolve-Path -LiteralPath $Workbook).Path
$syncargoBook = [IO.Compression.ZipFile]::OpenRead($syncargoXlsx)
function Read-WorkbookXml([string]$partName) {
  $part = $syncargoBook.GetEntry($partName)
  if (!$part) { return $null }
  $reader = [IO.StreamReader]::new($part.Open())
  try { return [xml]$reader.ReadToEnd() } finally { $reader.Dispose() }
}
function WorkbookCellValue($cell) {
  $value = $cell.SelectSingleNode("*[local-name()='v']")
  switch ($cell.GetAttribute('t')) {
    's' { return $syncargoStrings[[int]$value.InnerText] }
    'inlineStr' { return ($cell.SelectNodes(".//*[local-name()='t']") | ForEach-Object { $_.InnerText }) -join '' }
    'b' { return $value.InnerText -eq '1' }
    'e' { return '#EXCEL:' + $value.InnerText }
    default {
      if (!$value) { return $null }
      if (!$cell.GetAttribute('t')) { return [double]::Parse($value.InnerText, [Globalization.CultureInfo]::InvariantCulture) }
      return $value.InnerText
    }
  }
}
$syncargoStringsXml = Read-WorkbookXml 'xl/sharedStrings.xml'
$syncargoStrings = @()
if ($syncargoStringsXml) {
  $syncargoStrings = @($syncargoStringsXml.DocumentElement.SelectNodes("*[local-name()='si']") | ForEach-Object { ($_.SelectNodes(".//*[local-name()='t']") | ForEach-Object { $_.InnerText }) -join '' })
}
$syncargoSheetIndex = Read-WorkbookXml 'xl/workbook.xml'
$syncargoRelationships = Read-WorkbookXml 'xl/_rels/workbook.xml.rels'
$syncargoSheetParts = @{}
foreach ($relation in $syncargoRelationships.DocumentElement.ChildNodes) {
  $target = $relation.GetAttribute('Target')
  $syncargoSheetParts[$relation.GetAttribute('Id')] = if ($target.StartsWith('/')) { $target.TrimStart('/') } else { 'xl/' + $target }
}
$syncargoSheets = @()
foreach ($sheet in $syncargoSheetIndex.SelectNodes("//*[local-name()='sheet']")) {
  $syncargoDoc = Read-WorkbookXml $syncargoSheetParts[$sheet.GetAttribute('r:id')]
  $syncargoSheets += [pscustomobject]@{ Name=$sheet.GetAttribute('name'); State=$sheet.GetAttribute('state'); Doc=$syncargoDoc; Rows=@($syncargoDoc.SelectNodes("//*[local-name()='sheetData']/*[local-name()='row']")) }
}

function Date-Cell($value) {
  if ($null -eq $value -or [string]$value -eq '') { return $null }
  if ([string]$value -match '^\d{5}(?:\.\d+)?$') {
    return [DateTime]::FromOADate([double]$value).ToString('yyyy-MM-dd')
  }
  if ([string]$value -match '^\d{4}-\d{2}-\d{2}$') { return [string]$value }
  throw 'Unsupported workbook date'
}

function Convert-WorkbookSheet($name, $fields, [string[]]$dates = @(), $optionalHeaders = @{}) {
  $sheet = $syncargoSheets | Where-Object Name -eq $name
  if (!$sheet) { throw "Missing sheet: $name" }
  $headerRow = $sheet.Rows | Where-Object { $_.GetAttribute('r') -eq '7' }
  foreach ($cell in $headerRow.SelectNodes("*[local-name()='c']")) {
    $label = [string](WorkbookCellValue $cell)
    if ($optionalHeaders.ContainsKey($label.Trim())) {
      $column = $cell.GetAttribute('r') -replace '\d+$',''
      $fields[$column] = $optionalHeaders[$label.Trim()]
    }
  }
  foreach ($row in $sheet.Rows) {
    if ([int]$row.GetAttribute('r') -lt 8) { continue }
    $record = [ordered]@{}
    foreach ($cell in $row.SelectNodes("*[local-name()='c']")) {
      $column = $cell.GetAttribute('r') -replace '\d+$',''
      $field = $fields[$column]
      if (!$field) { continue }
      $value = WorkbookCellValue $cell
      $record[$field] = if ($field -in $dates) { Date-Cell $value } elseif ($null -ne $value) { ([string]$value).Trim() } else { $null }
    }
    if ($record[$fields['B']]) { [pscustomobject]$record }
  }
}

function Workbook-RefIds([string]$value) {
  foreach ($line in ($value -split '\r?\n')) {
    $ids = ($line -split '\|', 2)[0]
    [regex]::Matches($ids, '\b[ED]\d+\b') | ForEach-Object { $_.Value }
  }
}

try {
  $cardEvidenceHeaders = @{ '현재 상황 근거 ID'='statusEvidence'; '필요한 것 근거 ID'='needEvidence'; '다음 행동 근거 ID'='nextEvidence' }
  $dataset = [ordered]@{
    version = 1
    cases = @(Convert-WorkbookSheet '업무 건' @{ B='code'; C='transport'; D='status'; E='stage'; F='summary'; G='need'; H='nextAction'; I='dueDate'; J='dateNote'; K='day'; L='time'; M='shipper'; N='ownerRole'; O='refs'; P='source' } @('dueDate','day') $cardEvidenceHeaders)
    snapshots = @(Convert-WorkbookSheet '시점별 예시' @{ B='code'; C='day'; D='time'; E='status'; F='summary'; G='need'; H='nextAction'; I='dateNote'; J='refs'; K='source' } @('day') $cardEvidenceHeaders)
    checks = @(Convert-WorkbookSheet '확인할 일' @{ B='code'; C='category'; D='text'; E='ownerRole'; F='dateNote'; G='refs'; H='source' } @() @{ '검토 필요 여부'='reviewRequired' })
    facts = @(Convert-WorkbookSheet '최신 조건' @{ B='code'; C='label'; D='text'; E='assessment'; F='refs'; G='source' })
    events = @(Convert-WorkbookSheet '변경 이력' @{ B='code'; C='ref'; D='day'; E='time'; F='category'; G='actor'; H='text'; I='location'; J='supersedes'; K='source' } @('day'))
    documents = @(Convert-WorkbookSheet '서류·첨부' @{ B='code'; C='ref'; D='label'; E='assessment'; F='text'; G='check'; H='location'; I='refs'; J='source' })
    sources = @(Convert-WorkbookSheet '원문 목록' @{ B='ref'; C='category'; D='code'; E='day'; F='time'; G='label'; H='note' } @('day'))
  }
  $codes = @($dataset.cases | ForEach-Object code)
  if (!$codes.Count -or @($codes | Sort-Object -Unique).Count -ne $codes.Count) { throw 'Case codes must be present and unique.' }
  foreach ($row in $dataset.snapshots + $dataset.checks + $dataset.facts + $dataset.events + $dataset.documents) {
    if ($row.code -notin $codes) { throw "Unknown case code: $($row.code)" }
  }
  $knownRefs = @{}
  foreach ($row in $dataset.events + $dataset.documents) {
    $knownRefs["$($row.code):$($row.ref)"] = $true
  }
  foreach ($row in $dataset.cases + $dataset.snapshots) {
    foreach ($field in 'statusEvidence','needEvidence','nextEvidence') {
      $referenceIds = @(Workbook-RefIds $row.$field)
      if ($row.$field -and !$referenceIds.Count) { throw "Card evidence IDs are missing: $($row.code) $field" }
      foreach ($ref in $referenceIds) {
        if (!$knownRefs.ContainsKey("$($row.code):$ref")) { throw "Unknown card evidence ID: $($row.code) $ref" }
      }
    }
  }
  foreach ($row in $dataset.checks) {
    if ($row.reviewRequired -and $row.reviewRequired -notin '필요','불필요','미분류') {
      throw "Invalid review flag: $($row.code)"
    }
    if ($row.reviewRequired -ne '필요') { continue }
    $referenceIds = @(Workbook-RefIds $row.refs)
    if (!$row.text -or !$referenceIds.Count) { throw "Review text or evidence is missing: $($row.code)" }
    foreach ($ref in $referenceIds) {
      if (!$knownRefs.ContainsKey("$($row.code):$ref")) { throw "Unknown review evidence ID: $($row.code) $ref" }
    }
  }
  $folder = Join-Path (Resolve-Path -LiteralPath $ProjectRoot).Path '.syncargo-import'
  [IO.Directory]::CreateDirectory($folder) | Out-Null
  $payload = $dataset | ConvertTo-Json -Depth 6 -Compress
  [IO.File]::WriteAllText((Join-Path $folder 'workbook.json'), $payload, [Text.UTF8Encoding]::new($false))
  foreach ($key in $dataset.Keys | Where-Object { $_ -ne 'version' }) { "$key=$($dataset[$key].Count)" }
} finally {
  $syncargoBook.Dispose()
}
