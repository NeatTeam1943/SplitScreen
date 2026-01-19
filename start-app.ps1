# Change to the project directory
Set-Location $PSScriptRoot

# Wait a bit for system to fully boot
Start-Sleep -Seconds 10

# Start the development server
npm run dev
