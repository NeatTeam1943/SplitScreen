#!/bin/bash

# Copy the plist file to LaunchAgents directory
cp com.splitscreen.app.plist ~/Library/LaunchAgents/

# Load the launch agent
launchctl load ~/Library/LaunchAgents/com.splitscreen.app.plist

echo "Auto-start has been installed! The app will automatically start on system boot."
echo "To uninstall, run: launchctl unload ~/Library/LaunchAgents/com.splitscreen.app.plist"
