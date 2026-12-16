curl.exe -L -o "$env:USERPROFILE\Downloads\GreenGuard.apk" "https://expo.dev/artifacts/eas/voR6TBokCUQ3kLgpsImmYMwA1iSfXS-k2eLMYDmZCjo.apk"
Get-Item "$env:USERPROFILE\Downloads\GreenGuard.apk" | Select-Object Name, Length
