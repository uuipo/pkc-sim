# 一键启动本地「Poke'Catch 配队推荐与地区演进工具」镜像
# 用本地 HTTP 服务器伺服本目录，并打开浏览器（ES Modules + fetch 数据文件，不能用 file:// 直接打开）
$port = 8931
$python = "C:\Users\admin\AppData\Local\Programs\Python\Python311\python.exe"

# 端口已被占用（多半是已经启动过）则直接打开浏览器
$inUse = $false
try {
    $r = Invoke-WebRequest -Uri "http://127.0.0.1:$port/index.html" -UseBasicParsing -TimeoutSec 2
    $inUse = ($r.StatusCode -eq 200)
} catch {}

if (-not $inUse) {
    $dir = $PSScriptRoot
    Start-Process -FilePath $python -ArgumentList @("-m", "http.server", "$port", "--bind", "127.0.0.1", "--directory", "`"$dir`"") -WindowStyle Hidden
    Start-Sleep -Seconds 2
}

Start-Process "http://127.0.0.1:$port/index.html"
Write-Host "已打开 http://127.0.0.1:$port/index.html （图鉴页：/pokedex.html）" -ForegroundColor Green
Write-Host "关闭方式：本窗口可关，服务器在后台；要彻底停掉，在任务管理器里结束 python.exe（端口 $port），或运行："
Write-Host "  Stop-Process -Name python -ErrorAction SilentlyContinue  # 慎用：会杀掉所有 python 进程"
