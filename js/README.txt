iPadOS 26 HTTPS setup

1. Open this folder in VS Code.
2. In the VS Code terminal run: py -m pip install pynput
3. Run: powershell -ExecutionPolicy Bypass -File .\setup_https.ps1
4. If mkcert was installed, close/reopen VS Code and run step 3 again.
5. Copy the rootCA.pem path printed by the script to your iPad using AirDrop or Files.
6. Open rootCA.pem on iPad and install the profile in Settings.
7. Go to Settings > General > About > Certificate Trust Settings and enable full trust for the mkcert root certificate.
8. Run: py server.py (or press F5 and select the HTTPS launch profile).
9. Open the printed https://PC-IP:8765 address in Safari, tap Enable motion, allow access, hold the iPad level at your driving angle, then tap Calibrate.

Keep both devices on the same Wi-Fi and keep the server running. Only install the rootCA.pem created by your own PC for this project.

AXIS MAPPING UPDATE
The controller page has been corrected for the reported iPad landscape orientation:
- Tilt left/right = steering
- Tilt forward = throttle
- Tilt backward = brake
After replacing the project files, refresh Safari and tap Calibrate again.
