param(
    [string]$Profile = "web",
    [switch]$NoLiteLLM,
    [switch]$DumpConfig,
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$ExtraArgs
)

$ErrorActionPreference = "Stop"

$HealthUrl = "http://127.0.0.1:4000/health/liveliness"
$LiteLLMConfig = Join-Path $PSScriptRoot ".sambanova-eval\litellm_config.yaml"
$EnvFile = Join-Path $PSScriptRoot ".env"
$LiteLLMProcess = $null

function Import-DotEnv {
    param([string]$Path)
    if (-not (Test-Path $Path)) { return }
    foreach ($line in Get-Content -Path $Path) {
        $trimmed = $line.Trim()
        if (-not $trimmed -or $trimmed.StartsWith("#")) { continue }
        $idx = $trimmed.IndexOf("=")
        if ($idx -lt 1) { continue }
        $key = $trimmed.Substring(0, $idx).Trim()
        $val = $trimmed.Substring($idx + 1).Trim()
        if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
            $val = $val.Substring(1, $val.Length - 2)
        }
        [Environment]::SetEnvironmentVariable($key, $val, "Process")
    }
}

Import-DotEnv -Path $EnvFile

# Aislar DSH_HOME al directorio .dsh del repo
$env:DSH_HOME = Join-Path $PSScriptRoot ".dsh"

# Default para LITELLM_MASTER_KEY si no está definida
if ([string]::IsNullOrWhiteSpace($env:LITELLM_MASTER_KEY)) {
    $env:LITELLM_MASTER_KEY = "sk-no-key-required"
}

function Test-LiteLLMReady {
    try {
        $null = Invoke-RestMethod -Uri $HealthUrl -TimeoutSec 2 -ErrorAction Stop
        return $true
    } catch {
        return $false
    }
}

try {
    # Solo verificar/levantar LiteLLM si NO es -NoLiteLLM y NO es -DumpConfig
    if (-not $NoLiteLLM -and -not $DumpConfig) {
        if (Test-LiteLLMReady) {
            Write-Host "LiteLLM ya esta corriendo en http://127.0.0.1:4000" -ForegroundColor Green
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
            Write-Host "LiteLLM listo en http://127.0.0.1:4000" -ForegroundColor Green
        }
    }

    # Resolver comando dsh y definir funcion robusta para pasar argumentos nativos en PowerShell
    $DshCmd = Get-Command dsh -ErrorAction SilentlyContinue
    if ($null -ne $DshCmd) {
        Write-Host "Usando 'dsh' del PATH" -ForegroundColor Cyan
        function Invoke-Dsh {
            param([string[]]$DshArgs)
            & dsh @DshArgs
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        }
    } else {
        Write-Host "Usando 'npx -y @deepseek-ai/dsh'" -ForegroundColor Cyan
        function Invoke-Dsh {
            param([string[]]$DshArgs)
            & npx -y "@deepseek-ai/dsh" @DshArgs
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        }
    }

    if ($DumpConfig) {
        Write-Host "Volcando configuración resuelta para perfil '$Profile'..." -ForegroundColor Cyan
        Invoke-Dsh @("--profile", $Profile, "--dump-config")
    } else {
        Write-Host "Iniciando DSH con perfil '$Profile'..." -ForegroundColor Cyan
        $argsList = @("--profile", $Profile)
        if ($ExtraArgs) {
            $argsList += $ExtraArgs
        }
        Invoke-Dsh $argsList
    }
} finally {
    if ($null -ne $LiteLLMProcess -and -not $LiteLLMProcess.HasExited) {
        Write-Host "Deteniendo LiteLLM..." -ForegroundColor Yellow
        Stop-Process -Id $LiteLLMProcess.Id -Force -ErrorAction SilentlyContinue
    }
}
