BLOGGER PUBLISHER PRO - WINDOWS X64 STANDALONE

1. Launch Start-Dashboard.cmd from the installed directory or Start Menu.
2. On first run, enter your own admin username and password in the console.
3. Open http://localhost:1826. Included Node.js, dependencies and portable ImageMagick 7 are used automatically.
4. The dashboard binds to localhost. Reuse your existing Cloudflare Tunnel if desired.

Install in a new or empty folder. Existing installations should use the cumulative
patch rather than this setup. No administrator rights, global Node.js install or
npm install or separate ImageMagick installation are required for normal standalone use.

Account data, API keys, schedules and other application data live under the current
Windows user's .blogger-publisher folder. The workspace defaults to the installation
folder unless you specify an existing workspace. To reuse a separate workspace:
  Start-Dashboard.cmd "D:\Your Existing Workspace"
Back up both your old workspace and private data directory before migrating.
The installer does not carry credentials or your previous private data.

Stop the old dashboard if port 1826 is in use. Do not stop the Cloudflare Tunnel.
Enable-AutoStart.cmd is optional and runs only when this user logs in.
RC100 remains a release candidate pending real account and VPS acceptance testing.

ImageMagick is located in runtime\imagemagick inside the application folder.
Use the Universal cumulative patch to add it to an existing install; Lite has no binary runtime.
