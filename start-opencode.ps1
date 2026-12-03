$ErrorActionPreference = "Stop"

$HealthUrl = "http://localhost:4000/health/liveliness"
$LiteLLMConfig = Join-Path $PSScriptRoot ".sambanova-eval\litellm_config.yaml"
$LiteLLMProcess = $null

function Test-LiteLLMReady {
    try {
        $null = Invoke-RestMethod -Uri $HealthUrl -TimeoutSec 2 -ErrorAction Stop
        return $true
    } catch {
        return $false
    }
}

try {
    if (Test-LiteLLMReady) {
        Write-Host "LiteLLM ya esta corriendo en http://localhost:4000" -ForegroundColor Green
    } else {
        Write-Host "Iniciando LiteLLM en segundo plano (puede tardar ~35s en cargar)..." -ForegroundColor Cyan
        $LiteLLMProcess = Start-Process -FilePath "litellm" `
            -ArgumentList "--config", $LiteLLMConfig, "--port", "4000" `
            -WindowStyle Hidden `
            -PassThru

        $MaxWaitSeconds = 90
        $Elapsed = 0
        while (-not (Test-LiteLLMReady)) {
            if ($LiteLLMProcess.HasExited) {
                throw "LiteLLM se cerro inesperadamente (codigo $($LiteLLMProcess.ExitCode))."
            }
            if ($Elapsed -ge $MaxWaitSeconds) {
                throw "Tiempo de espera agotado ($MaxWaitSeconds s) esperando a LiteLLM."
            }
            Start-Sleep -Seconds 2
            $Elapsed += 2
            Write-Host "." -NoNewline
        }
        Write-Host ""
        Write-Host "LiteLLM listo en http://localhost:4000" -ForegroundColor Green
    }

    Write-Host "Iniciando OpenCode..." -ForegroundColor Cyan
    opencode
} finally {
    if ($null -ne $LiteLLMProcess -and -not $LiteLLMProcess.HasExited) {
        Write-Host "Deteniendo LiteLLM..." -ForegroundColor Yellow
        Stop-Process -Id $LiteLLMProcess.Id -Force -ErrorAction SilentlyContinue
    }
}
