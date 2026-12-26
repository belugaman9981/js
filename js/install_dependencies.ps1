$ErrorActionPreference = "Stop"
py -m pip install --upgrade pip
py -m pip install vgamepad
Write-Host "\nIMPORTANT: vgamepad also needs the ViGEmBus virtual gamepad driver installed on Windows. Install the ViGEmBus driver from its official GitHub release page, then reboot Windows."
Write-Host "After reboot, run setup_https.ps1 if certificates are not already present, then py server.py."

py -m pip install mss pillow
